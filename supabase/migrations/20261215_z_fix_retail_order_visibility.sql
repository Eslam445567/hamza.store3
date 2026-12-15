-- شغّل هذا الملف بعد 20261215_hamza_retail_internal.sql.
-- يعرض للموظف/المسوق بيانات البيع اللازمة للفاتورة، مع إبقاء التكلفة والربح للإدارة فقط.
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

revoke all on function public.retail_order_json(uuid, boolean) from public;
revoke all on function public.retail_order_json(uuid, boolean) from authenticated;
