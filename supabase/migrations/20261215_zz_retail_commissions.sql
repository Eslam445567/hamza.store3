-- نظام عمولات مسوقي القطاعي.
-- يجب تشغيل هذا الملف بعد 20261215_hamza_retail_internal.sql وملف z السابق.

alter table public.retail_offers
  add column if not exists marketer_commission numeric(12,2) not null default 0;

alter table public.retail_orders
  add column if not exists marketer_commission numeric(12,2) not null default 0;

create or replace function public.retail_offer_json(
  p_offer_id uuid,
  p_include_cost boolean default false
) returns jsonb
language sql
stable
security definer
set search_path=public
as $$
  select jsonb_build_object(
    'id', o.id,
    'name', o.name,
    'description', o.description,
    'imageUrl', o.image_url,
    'images', o.images,
    'price', o.price,
    'marketerCommission', case when p_include_cost then o.marketer_commission else null end,
    'isActive', o.is_active,
    'isArchived', o.is_archived,
    'createdAt', o.created_at,
    'updatedAt', o.updated_at,
    'items', coalesce((
      select jsonb_agg(jsonb_build_object(
        'id', i.id,
        'name', i.item_name,
        'size', i.item_size,
        'type', i.item_type,
        'quantity', i.quantity,
        'unitCost', case when p_include_cost then i.unit_cost else null end
      ) order by i.created_at, i.id)
      from public.retail_offer_items i
      where i.offer_id = o.id
    ), '[]'::jsonb)
  )
  from public.retail_offers o
  where o.id = p_offer_id;
$$;

create or replace function public.retail_order_json(
  p_order_id uuid,
  p_include_financial boolean default false
) returns jsonb
language sql
stable
security definer
set search_path=public
as $$
  select jsonb_build_object(
    'id', o.id,
    'orderNumber', o.order_number,
    'requestId', o.request_id,
    'customerName', o.customer_name,
    'phone', o.phone,
    'alternatePhone', o.alternate_phone,
    'governorate', o.governorate,
    'city', o.city,
    'address', o.address,
    'notes', o.notes,
    'marketerId', o.marketer_id,
    'marketerName', coalesce(marketer.name, ''),
    'status', o.status,
    'subtotal', o.subtotal,
    'discount', o.discount,
    'shippingFee', o.shipping_fee,
    'shippingCost', case when p_include_financial then o.shipping_cost else null end,
    'saleTotal', o.sale_total,
    'costTotal', case when p_include_financial then o.cost_total else null end,
    'profitTotal', case when p_include_financial then o.profit_total else null end,
    'marketerCommission', o.marketer_commission,
    'createdAt', o.created_at,
    'updatedAt', o.updated_at,
    'items', coalesce((
      select jsonb_agg(jsonb_build_object(
        'id', oi.id,
        'offerId', oi.offer_id,
        'kind', oi.item_kind,
        'name', oi.offer_name_snapshot,
        'price', oi.offer_price_snapshot,
        'quantity', oi.quantity,
        'saleTotal', oi.sale_total,
        'costTotal', case when p_include_financial then oi.cost_total else null end,
        'details', coalesce((
          select jsonb_agg(jsonb_build_object(
            'id', d.id,
            'name', d.item_name_snapshot,
            'size', d.item_size_snapshot,
            'type', d.item_type_snapshot,
            'quantityPerOffer', d.quantity_per_offer,
            'requestedQuantity', d.requested_quantity,
            'preparedQuantity', d.prepared_quantity,
            'unitCost', case when p_include_financial then d.unit_cost_snapshot else null end
          ) order by d.created_at, d.id)
          from public.retail_order_item_details d
          where d.order_item_id = oi.id
        ), '[]'::jsonb)
      ) order by oi.created_at, oi.id)
      from public.retail_order_items oi
      where oi.order_id = o.id
    ), '[]'::jsonb)
  )
  from public.retail_orders o
  left join public.profiles marketer on marketer.id = o.marketer_id
  where o.id = p_order_id;
$$;

create or replace function public.admin_set_retail_offer_commission(
  p_offer_id uuid,
  p_commission numeric default 0
) returns jsonb
language plpgsql
security definer
set search_path=public
as $$
begin
  if public.retail_caller_role() <> 'admin' then
    raise exception 'Admin access required';
  end if;
  update public.retail_offers
  set marketer_commission = greatest(0, coalesce(p_commission, 0)), updated_at = now()
  where id = p_offer_id;
  if not found then raise exception 'Offer not found'; end if;
  return public.retail_offer_json(p_offer_id, true);
end;
$$;

create or replace function public.admin_set_retail_order_commission(
  p_order_id uuid,
  p_commission numeric default 0
) returns jsonb
language plpgsql
security definer
set search_path=public
as $$
begin
  if public.retail_caller_role() <> 'admin' then
    raise exception 'Admin access required';
  end if;
  update public.retail_orders
  set marketer_commission = greatest(0, coalesce(p_commission, 0)), updated_at = now()
  where id = p_order_id;
  if not found then raise exception 'Retail order not found'; end if;
  insert into public.retail_order_audit_log(order_id, actor_id, action, details)
  values(p_order_id, auth.uid(), 'commission_update', jsonb_build_object('commission', greatest(0, coalesce(p_commission, 0))));
  return public.retail_order_json(p_order_id, true);
end;
$$;

create or replace function public.get_retail_reports(
  p_from date default null,
  p_to date default null,
  p_marketer_id uuid default null,
  p_status text default null
) returns jsonb
language plpgsql
security definer
stable
set search_path=public
as $$
declare
  r text := public.retail_caller_role();
begin
  if r <> 'admin' then raise exception 'Admin access required'; end if;
  return (
    select jsonb_build_object(
      'summary', jsonb_build_object(
        'orders', count(*),
        'newOrders', count(*) filter (where o.status in ('new','pending')),
        'completedOrders', count(*) filter (where o.status = 'completed'),
        'cancelledOrders', count(*) filter (where o.status = 'cancelled'),
        'sales', coalesce(sum(o.sale_total), 0),
        'costs', coalesce(sum(o.cost_total), 0),
        'profits', coalesce(sum(o.profit_total), 0),
        'commissions', coalesce(sum(o.marketer_commission), 0),
        'netProfit', coalesce(sum(o.profit_total - o.marketer_commission), 0)
      ),
      'offers', coalesce((
        select jsonb_agg(jsonb_build_object('offerId', x.offer_id, 'name', x.name, 'quantity', x.quantity) order by x.quantity desc)
        from (
          select oi.offer_id, oi.offer_name_snapshot name, sum(oi.quantity)::numeric quantity
          from public.retail_order_items oi
          join public.retail_orders z on z.id = oi.order_id
          where oi.offer_id is not null
            and (p_from is null or z.created_at::date >= p_from)
            and (p_to is null or z.created_at::date <= p_to)
            and (p_marketer_id is null or z.marketer_id = p_marketer_id)
            and (p_status is null or p_status = '' or z.status = p_status)
          group by oi.offer_id, oi.offer_name_snapshot
        ) x
      ), '[]'::jsonb),
      'marketers', coalesce((
        select jsonb_agg(jsonb_build_object(
          'id', x.id, 'name', x.name, 'orders', x.orders, 'sales', x.sales,
          'profits', x.profits, 'commission', x.commission, 'netProfit', x.profits - x.commission
        ) order by x.sales desc)
        from (
          select p.id, p.name, count(z.id) orders,
            coalesce(sum(z.sale_total), 0) sales,
            coalesce(sum(z.profit_total), 0) profits,
            coalesce(sum(z.marketer_commission), 0) commission
          from public.profiles p
          left join public.retail_orders z on z.marketer_id = p.id
            and (p_from is null or z.created_at::date >= p_from)
            and (p_to is null or z.created_at::date <= p_to)
            and (p_status is null or p_status = '' or z.status = p_status)
          where p.role = 'marketer'
            and (p_marketer_id is null or p.id = p_marketer_id)
          group by p.id, p.name
        ) x
      ), '[]'::jsonb),
      'daily', coalesce((
        select jsonb_agg(jsonb_build_object('day', x.report_day, 'orders', x.orders, 'sales', x.sales, 'profits', x.profits) order by x.report_day)
        from (
          select z.created_at::date report_day, count(*) orders,
            coalesce(sum(z.sale_total), 0) sales,
            coalesce(sum(z.profit_total), 0) profits
          from public.retail_orders z
          where (p_from is null or z.created_at::date >= p_from)
            and (p_to is null or z.created_at::date <= p_to)
            and (p_marketer_id is null or z.marketer_id = p_marketer_id)
            and (p_status is null or p_status = '' or z.status = p_status)
          group by z.created_at::date
        ) x
      ), '[]'::jsonb)
    )
    from public.retail_orders o
    where (p_from is null or o.created_at::date >= p_from)
      and (p_to is null or o.created_at::date <= p_to)
      and (p_marketer_id is null or o.marketer_id = p_marketer_id)
      and (p_status is null or p_status = '' or o.status = p_status)
  );
end;
$$;

revoke all on function public.admin_set_retail_offer_commission(uuid, numeric) from public;
grant execute on function public.admin_set_retail_offer_commission(uuid, numeric) to authenticated;
revoke all on function public.admin_set_retail_order_commission(uuid, numeric) from public;
grant execute on function public.admin_set_retail_order_commission(uuid, numeric) to authenticated;
