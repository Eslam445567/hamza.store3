-- أسعار القطاعي قبل الخصم وبعد الخصم.
-- يجب تشغيل هذا الملف بعد 20261215_zz_retail_commissions.sql.

alter table public.retail_offers
  add column if not exists original_price numeric(12,2) not null default 0;

alter table public.retail_order_items
  add column if not exists offer_original_price_snapshot numeric(12,2) not null default 0;

update public.retail_offers
set original_price = price
where original_price = 0;

update public.retail_order_items oi
set offer_original_price_snapshot = coalesce(nullif(o.original_price, 0), o.price, oi.offer_price_snapshot)
from public.retail_offers o
where oi.offer_id = o.id;

create or replace function public.retail_set_order_item_original_price()
returns trigger
language plpgsql
security definer
set search_path=public
as $$
declare
  v_original numeric;
begin
  if new.offer_id is not null then
    select coalesce(nullif(original_price, 0), price)
    into v_original
    from public.retail_offers
    where id = new.offer_id;
  end if;
  new.offer_original_price_snapshot := coalesce(v_original, new.offer_price_snapshot, 0);
  return new;
end;
$$;

drop trigger if exists retail_order_item_original_price on public.retail_order_items;
create trigger retail_order_item_original_price
before insert or update of offer_id, offer_price_snapshot
on public.retail_order_items
for each row execute function public.retail_set_order_item_original_price();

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
    'originalPrice', coalesce(nullif(o.original_price, 0), o.price),
    'marketerCommission', case when p_include_cost then o.marketer_commission else null end,
    'isActive', o.is_active,
    'isArchived', o.is_archived,
    'createdAt', o.created_at,
    'updatedAt', o.updated_at,
    'items', coalesce((
      select jsonb_agg(jsonb_build_object(
        'id', i.id, 'name', i.item_name, 'size', i.item_size, 'type', i.item_type,
        'quantity', i.quantity, 'unitCost', case when p_include_cost then i.unit_cost else null end
      ) order by i.created_at, i.id)
      from public.retail_offer_items i where i.offer_id = o.id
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
    'id', o.id, 'orderNumber', o.order_number, 'requestId', o.request_id,
    'customerName', o.customer_name, 'phone', o.phone, 'alternatePhone', o.alternate_phone,
    'governorate', o.governorate, 'city', o.city, 'address', o.address, 'notes', o.notes,
    'marketerId', o.marketer_id, 'marketerName', coalesce(marketer.name, ''), 'status', o.status,
    'subtotal', o.subtotal, 'discount', o.discount, 'shippingFee', o.shipping_fee,
    'shippingCost', case when p_include_financial then o.shipping_cost else null end,
    'saleTotal', o.sale_total,
    'costTotal', case when p_include_financial then o.cost_total else null end,
    'profitTotal', case when p_include_financial then o.profit_total else null end,
    'marketerCommission', o.marketer_commission,
    'createdAt', o.created_at, 'updatedAt', o.updated_at,
    'items', coalesce((
      select jsonb_agg(jsonb_build_object(
        'id', oi.id, 'offerId', oi.offer_id, 'kind', oi.item_kind,
        'name', oi.offer_name_snapshot, 'price', oi.offer_price_snapshot,
        'originalPrice', coalesce(nullif(oi.offer_original_price_snapshot, 0), oi.offer_price_snapshot),
        'quantity', oi.quantity, 'saleTotal', oi.sale_total,
        'costTotal', case when p_include_financial then oi.cost_total else null end,
        'details', coalesce((
          select jsonb_agg(jsonb_build_object(
            'id', d.id, 'name', d.item_name_snapshot, 'size', d.item_size_snapshot,
            'type', d.item_type_snapshot, 'quantityPerOffer', d.quantity_per_offer,
            'requestedQuantity', d.requested_quantity, 'preparedQuantity', d.prepared_quantity,
            'unitCost', case when p_include_financial then d.unit_cost_snapshot else null end
          ) order by d.created_at, d.id)
          from public.retail_order_item_details d where d.order_item_id = oi.id
        ), '[]'::jsonb)
      ) order by oi.created_at, oi.id)
      from public.retail_order_items oi where oi.order_id = o.id
    ), '[]'::jsonb)
  )
  from public.retail_orders o
  left join public.profiles marketer on marketer.id = o.marketer_id
  where o.id = p_order_id;
$$;

create or replace function public.admin_set_retail_offer_original_price(
  p_offer_id uuid,
  p_original_price numeric default 0
) returns jsonb
language plpgsql
security definer
set search_path=public
as $$
begin
  if public.retail_caller_role() <> 'admin' then raise exception 'Admin access required'; end if;
  update public.retail_offers
  set original_price = greatest(price, greatest(0, coalesce(p_original_price, price))), updated_at = now()
  where id = p_offer_id;
  if not found then raise exception 'Offer not found'; end if;
  return public.retail_offer_json(p_offer_id, true);
end;
$$;

revoke all on function public.admin_set_retail_offer_original_price(uuid, numeric) from public;
grant execute on function public.admin_set_retail_offer_original_price(uuid, numeric) to authenticated;
