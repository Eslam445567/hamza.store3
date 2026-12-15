-- إصلاح تعارض اسم offer_id عند حفظ أو تعديل العرض.
create or replace function public.admin_retail_offer_action(
  p_action text,
  p_offer_id uuid default null,
  p_payload jsonb default '{}'::jsonb
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_offer_id uuid := p_offer_id;
  item jsonb;
  result jsonb;
begin
  if public.retail_caller_role() <> 'admin' then
    raise exception 'Admin access required';
  end if;

  if p_action = 'create' then
    insert into public.retail_offers(name, description, image_url, images, price, is_active, created_by)
    values (
      btrim(coalesce(p_payload->>'name', 'عرض قطاعي')),
      coalesce(p_payload->>'description', ''),
      coalesce(p_payload->>'imageUrl', ''),
      coalesce(p_payload->'images', '[]'::jsonb),
      greatest(0, coalesce((p_payload->>'price')::numeric, 0)),
      coalesce((p_payload->>'isActive')::boolean, true),
      auth.uid()
    ) returning id into v_offer_id;
  elsif p_action = 'update' then
    if v_offer_id is null then raise exception 'Offer id is required'; end if;
    update public.retail_offers
    set name = coalesce(nullif(btrim(p_payload->>'name'), ''), name),
        description = coalesce(p_payload->>'description', description),
        image_url = coalesce(p_payload->>'imageUrl', image_url),
        images = coalesce(p_payload->'images', images),
        price = case when p_payload ? 'price' then greatest(0, coalesce((p_payload->>'price')::numeric, 0)) else price end,
        is_active = coalesce((p_payload->>'isActive')::boolean, is_active),
        updated_at = now()
    where id = v_offer_id;
  elsif p_action = 'archive' then
    update public.retail_offers set is_active = false, is_archived = true, updated_at = now() where id = v_offer_id;
  elsif p_action = 'toggle' then
    update public.retail_offers set is_active = not is_active, updated_at = now() where id = v_offer_id;
  else
    raise exception 'Unknown offer action';
  end if;

  if not exists (select 1 from public.retail_offers where id = v_offer_id) then
    raise exception 'Offer not found';
  end if;

  if p_action in ('create', 'update') and p_payload ? 'items' then
    delete from public.retail_offer_items
    where public.retail_offer_items.offer_id = v_offer_id;

    for item in select value from jsonb_array_elements(coalesce(p_payload->'items', '[]'::jsonb)) loop
      insert into public.retail_offer_items(offer_id, item_name, item_size, item_type, quantity, unit_cost)
      values (
        v_offer_id,
        btrim(coalesce(item->>'name', 'صنف')),
        btrim(coalesce(item->>'size', '')),
        btrim(coalesce(item->>'type', '')),
        greatest(1, coalesce((item->>'quantity')::integer, 1)),
        greatest(0, coalesce((item->>'unitCost')::numeric, 0))
      );
    end loop;
  end if;

  insert into public.retail_order_audit_log(offer_id, actor_id, action, details)
  values (v_offer_id, auth.uid(), 'offer_' || p_action, p_payload);

  select public.retail_offer_json(v_offer_id, true) into result;
  return result;
end;
$$;

revoke all on function public.admin_retail_offer_action(text, uuid, jsonb) from public;
grant execute on function public.admin_retail_offer_action(text, uuid, jsonb) to authenticated;
