(function () {
  'use strict';

  const labels = { new: 'جديد', pending: 'معلق', processing: 'قيد المعالجة', prepared: 'تم التجهيز', shipped: 'قيد التوصيل', completed: 'مكتمل', cancelled: 'ملغي', returned: 'مرتجع' };
  const state = { offers: [], orders: [], status: '', search: '', from: '', to: '', selected: new Set() };
  const user = () => Storage.getCurrentUser();
  const admin = () => user()?.role === 'admin';
  const fulfillment = () => user()?.role === 'fulfillment';
  const n = value => { const amount = Number(value); return Number.isFinite(amount) ? amount.toLocaleString('en-US', { maximumFractionDigits: 2 }) : '0'; };
  const money = value => `${n(value)} ج.م`;
  const val = (obj, key, fallback = '') => obj?.[key] ?? fallback;
  const statusOptions = selected => Object.entries(labels).map(([key, label]) => `<option value="${key}" ${key === selected ? 'selected' : ''}>${label}</option>`).join('');
  const itemRows = (items = [], costs = true) => (items.length ? items : [{ name: '', size: '', type: '', quantity: 1, unitCost: 0 }]).map((item, index) => `<div class="retail-item-row" data-retail-item-row>
    <input class="field-control" data-item-name placeholder="اسم الصنف" value="${escapeAttr(val(item, 'name'))}" required>
    <input class="field-control" data-item-size placeholder="المقاس" value="${escapeAttr(val(item, 'size'))}">
    <input class="field-control" data-item-type placeholder="النوع" value="${escapeAttr(val(item, 'type'))}">
    <input class="field-control" data-item-quantity type="number" min="1" value="${Math.max(1, Number(val(item, 'quantity', 1)) || 1)}" required>
    ${costs ? `<input class="field-control" data-item-cost type="number" min="0" step="0.01" placeholder="التكلفة" value="${Number(val(item, 'unitCost', 0)) || 0}">` : ''}
    <button type="button" class="action-btn danger" data-remove-retail-item aria-label="حذف الصنف">حذف</button>
  </div>`).join('');

  async function loadOffers(includeArchived = admin()) {
    state.offers = await Storage.getRetailOffers(includeArchived);
    return state.offers;
  }

  const pageHead = (title, text, actions = '') => `<div class="page-head"><div><h1>${title}</h1><p>${text}</p></div><div class="page-actions">${actions}</div></div>`;
  const stat = (icon, label, value, tone = '') => `<div class="stat-card ${tone}"><div class="stat-icon">${icon}</div><div><div class="stat-value">${n(value)}</div><div class="stat-label">${label}</div></div></div>`;
  const retailStats = orders => ({
    total: orders.length,
    fresh: orders.filter(o => ['new', 'pending'].includes(o.status)).length,
    done: orders.filter(o => o.status === 'completed').length,
    cancelled: orders.filter(o => o.status === 'cancelled').length,
    sales: orders.reduce((sum, o) => sum + Number(o.saleTotal || 0), 0),
    costs: orders.reduce((sum, o) => sum + Number(o.costTotal || 0), 0),
    profits: orders.reduce((sum, o) => sum + Number(o.profitTotal || 0), 0)
  });

  async function showDashboard() {
    try { await Promise.all([loadOffers(), Storage.getRetailOrders().then(orders => { state.orders = orders; })]); }
    catch (error) { showToast(window.friendlyErrorMessage?.(error) || 'شغّل ترحيل القطاعي أولًا', 'error'); return; }
    const s = retailStats(state.orders);
    mainContent.innerHTML = pageHead('لوحة تحكم القطاعي – Hamza Store', 'إدارة منفصلة لأوردرات القطاعي والعروض والمبيعات.', `<button class="btn btn-primary" id="retail-add">＋ إضافة أوردر قطاعي</button>`) +
      `<div class="retail-oms-banner"><div><span>HAMZA STORE</span><h2>قطاعي أسرع، متابعة أوضح</h2><p>العروض ومحتوياتها تُثبت داخل الأوردر وقت التسجيل ولا تتغير في الأوردرات القديمة.</p></div><div class="retail-oms-badge">${state.offers.filter(o => o.isActive && !o.isArchived).length} عرض نشط</div></div>` +
      `<div class="stats-grid retail-stat-grid">${stat('🛒', 'إجمالي الأوردرات', s.total)}${stat('🆕', 'جديدة / معلقة', s.fresh, 'warning')}${stat('✅', 'مكتملة', s.done, 'success')}${stat('🚫', 'ملغاة', s.cancelled, 'danger')}${admin() ? stat('💰', 'المبيعات', money(s.sales)) + stat('📦', 'التكاليف', money(s.costs)) + stat('📈', 'صافي الربح', money(s.profits), 'success') : ''}</div>` +
      `<div class="card"><div class="card-head"><h2>أحدث أوردرات القطاعي</h2><button class="btn btn-outline btn-small" id="retail-view-orders">عرض الكل</button></div>${retailTable(state.orders.slice(0, 8))}</div>`;
    document.getElementById('retail-add').onclick = () => RetailOMSApp.showAddOrder();
    document.getElementById('retail-view-orders').onclick = () => RetailOMSApp.showOrders();
    bindOrderButtons();
  }

  function retailTable(orders) {
    const isAdmin = admin();
    const rows = orders.length ? orders.map(order => `<tr class="order-card-row retail-status-${escapeAttr(order.status || 'new')} ${order.status === 'completed' ? 'order-completed' : ''}">
      ${isAdmin ? `<td class="order-card-select" data-label="تحديد"><input type="checkbox" data-retail-select="${escapeAttr(order.id)}" ${state.selected.has(order.id) ? 'checked' : ''} aria-label="تحديد الأوردر ${escapeAttr(order.orderNumber)}"></td>` : ''}
      <td data-label="رقم الأوردر"><b>${escapeHTML(order.orderNumber)}</b></td>
      <td data-label="العميل">${escapeHTML(order.customerName)}<small class="text-muted" style="display:block">${escapeHTML(order.phone)}</small></td>
      <td class="order-card-product" data-label="العروض والأصناف">${escapeHTML((order.items || []).map(item => `${item.name} × ${item.quantity}`).join('، ') || '—')}</td>
      <td data-label="الحالة">${statusBadge(order.status)}</td>
      ${isAdmin ? `<td class="money" data-label="المبيعات">${money(order.saleTotal)}</td><td class="money text-success" data-label="الربح">${money(order.profitTotal)}</td>` : ''}
      <td data-label="المسوق">${escapeHTML(order.marketerName || '—')}</td>
      <td data-label="التاريخ">${formatDate(order.createdAt)}</td>
      <td class="order-card-actions" data-label="إجراءات"><div class="actions"><button class="action-btn" data-retail-detail="${escapeAttr(order.id)}">👁️ كل التفاصيل</button><button class="action-btn" data-retail-invoice="${escapeAttr(order.id)}">🧾 فاتورة</button>${isAdmin ? `<button class="action-btn danger" data-retail-delete="${escapeAttr(order.id)}">🗑️ حذف</button>` : ''}</div></td>
    </tr>`).join('') : `<tr><td colspan="${isAdmin ? 10 : 7}"><div class="empty-state"><div class="empty-icon">📭</div>لا توجد أوردرات قطاعي</div></td></tr>`;
    return `<div class="order-table-wrap"><table class="order-table retail-order-table ${isAdmin ? 'retail-admin-table' : 'retail-marketer-table'}"><thead><tr>${isAdmin ? '<th><input type="checkbox" data-retail-select-all aria-label="تحديد الكل"></th>' : ''}<th>رقم الأوردر</th><th>العميل</th><th>العروض والأصناف</th><th>الحالة</th>${isAdmin ? '<th>المبيعات</th><th>الربح</th>' : ''}<th>المسوق</th><th>التاريخ</th><th>إجراء</th></tr></thead><tbody>${rows}</tbody></table></div>`;
  }

  function bindOrderButtons() {
    document.querySelectorAll('[data-retail-detail]').forEach(button => { button.onclick = () => showOrderDetail(button.dataset.retailDetail); });
    document.querySelectorAll('[data-retail-invoice]').forEach(button => { button.onclick = () => printRetailInvoice(state.orders.find(order => order.id === button.dataset.retailInvoice)); });
    document.querySelectorAll('[data-retail-delete]').forEach(button => { button.onclick = async () => { if (!confirm('هل أنت متأكد من حذف أوردر القطاعي؟ لا يمكن التراجع عن هذه العملية.')) return; try { await Storage.deleteRetailOrder(button.dataset.retailDelete); showToast('تم حذف أوردر القطاعي'); RetailOMSApp.showOrders(); } catch (error) { console.error(error); showToast(window.friendlyErrorMessage?.(error) || 'تعذر حذف الأوردر', 'error'); } }; });
    bindRetailSelection();
  }

  function bindRetailSelection() {
    const checks = [...document.querySelectorAll('[data-retail-select]')];
    const all = document.querySelector('[data-retail-select-all]');
    const button = document.getElementById('retail-print-shipping');
    const update = () => {
      if (button) { button.disabled = !state.selected.size; button.textContent = state.selected.size ? `🚚 كشف الشحن (${state.selected.size})` : '🚚 كشف شحن محدد'; }
      if (all && checks.length) all.checked = checks.every(check => check.checked);
    };
    checks.forEach(check => { check.onchange = () => { if (check.checked) state.selected.add(check.dataset.retailSelect); else state.selected.delete(check.dataset.retailSelect); update(); }; });
    all?.addEventListener('change', () => { checks.forEach(check => { check.checked = all.checked; if (all.checked) state.selected.add(check.dataset.retailSelect); else state.selected.delete(check.dataset.retailSelect); }); update(); });
    button?.addEventListener('click', () => { const orders = state.orders.filter(order => state.selected.has(order.id)); window.printShippingOrders(orders, { includeCosts: true, title: 'كشف شحن أوردرات القطاعي' }); });
    update();
  }

  function printRetailInvoice(order) {
    if (!order) return;
    const sourceItems = Array.isArray(order.items) && order.items.length ? order.items : [];
    const items = sourceItems.map(item => ({ productName: String(item.name || 'منتج'), quantity: Math.max(1, Number(item.quantity) || 1), salePrice: Number(item.price) || 0, originalPrice: Number(item.originalPrice || item.price || 0), details: item.kind === 'offer' && Array.isArray(item.details) ? item.details : [], isOffer: item.kind === 'offer' }));
    const moneyValue = value => Number(value || 0).toLocaleString('en-US', { maximumFractionDigits: 2 });
    const saleSubtotal = Number(order.subtotal ?? items.reduce((sum, item) => sum + item.salePrice * item.quantity, 0));
    const originalSubtotal = items.reduce((sum, item) => sum + item.originalPrice * item.quantity, 0);
    const offerDiscount = Math.max(0, originalSubtotal - saleSubtotal);
    const extraDiscount = Number(order.discount || 0);
    const shippingFee = Number(order.shippingFee || 0);
    const grandTotal = Number(order.saleTotal ?? Math.max(0, saleSubtotal - extraDiscount + shippingFee));
    const invoiceRows = items.map((item, index) => { const details = item.details.map(detail => `<div class="offer-detail"><b>${escapeHTML(detail.name || 'صنف')}</b>${[detail.size, detail.type].filter(Boolean).length ? ` · ${escapeHTML([detail.size, detail.type].filter(Boolean).join(' · '))}` : ''} <span>× ${detail.requestedQuantity || 0}</span></div>`).join(''); return `<tr><td class="num">${index + 1}</td><td><strong>${escapeHTML(item.productName)}</strong>${item.isOffer ? '<small class="offer-tag">عرض</small>' : ''}</td><td class="details-cell">${details || '<span class="muted">—</span>'}</td><td class="num">${item.quantity}</td><td class="money">${moneyValue(item.originalPrice)} ج.م</td><td class="money">${moneyValue(item.salePrice)} ج.م</td><td class="money">${moneyValue(item.salePrice * item.quantity)} ج.م</td></tr>`; }).join('');
    const logoUrl = typeof window.getAppLogoUrl === 'function' ? window.getAppLogoUrl() : '';
    const popup = window.open('', '_blank', 'width=820,height=920');
    if (!popup) return showToast('اسمح بالنوافذ المنبثقة لطباعة الفاتورة', 'warning');
    popup.document.write(`<!doctype html><html lang="ar" dir="rtl"><head><meta charset="utf-8"><title>فاتورة ${escapeHTML(order.orderNumber)}</title><style>*{box-sizing:border-box}body{margin:0;padding:28px;font-family:Tahoma,Arial,sans-serif;color:#172b4d;background:#eef3f8}main{max-width:850px;margin:auto;background:#fff;border:1px solid #d5dfeb;border-radius:18px;padding:28px;box-shadow:0 16px 45px rgba(30,58,95,.12)}.invoice-head{display:flex;justify-content:space-between;align-items:center;gap:20px;border:1px solid #d9e2ec;border-top:5px solid #1e3a5f;border-radius:14px;padding:18px 20px;background:linear-gradient(135deg,#fff,#f5f8fb)}.brand{font-size:22px;font-weight:800;color:#1e3a5f}.invoice-head div div:last-child{color:#6b7280;margin-top:5px}.invoice-title{font-size:27px;font-weight:800;color:#1e3a5f}.meta{display:grid;grid-template-columns:repeat(2,1fr);gap:10px;margin:18px 0;padding:15px;border:1px solid #d9e2ec;border-radius:12px;background:#f8fafc}.meta div{display:flex;justify-content:space-between;gap:12px;padding:8px 10px;border:1px solid #e4ebf3;border-radius:8px;background:#fff}.meta span{color:#6b7280}.meta b{font-weight:700}.table-card{border:1px solid #cdd9e6;border-radius:12px;overflow:hidden}table{width:100%;border-collapse:collapse;table-layout:fixed}th,td{padding:12px 9px;border-bottom:1px solid #e1e8f0;text-align:right;vertical-align:top;overflow-wrap:anywhere}th{background:#1e3a5f;color:#fff;font-size:12px}tbody tr:last-child td{border-bottom:0}tbody tr:nth-child(even){background:#f8fafc}td.num,th.num{text-align:center;width:5%}td.money,th.money{text-align:left;direction:ltr;white-space:nowrap;width:13%}.details-cell{font-size:11px;color:#40536b;line-height:1.65}.offer-detail{display:block;padding:3px 0;border-bottom:1px dashed #dbe4ee}.offer-detail:last-child{border-bottom:0}.offer-detail span{color:#6b7280}.offer-tag{display:inline-block;margin-right:8px;padding:2px 7px;border-radius:999px;background:#fff3d6;color:#9a6a08;font-size:10px}.muted{color:#9aa7b5}.summary{margin-top:18px;margin-right:auto;width:360px;border:1px solid #d9e2ec;border-radius:12px;padding:10px 15px;background:#f8fafc}.summary div{display:flex;justify-content:space-between;padding:6px 0;border-bottom:1px solid #e6edf4}.summary div:last-child{border-bottom:0}.total{display:flex;justify-content:space-between;margin-top:14px;padding:16px 18px;border:2px solid #f0b94b;background:#fff6df;border-radius:12px;font-size:20px;font-weight:800;color:#172b4d}.invoice-actions{display:flex;justify-content:center;gap:10px;margin-top:24px}.invoice-actions button{border:0;border-radius:9px;padding:11px 22px;font:inherit;font-weight:700;cursor:pointer}.print-btn{background:#1e3a5f;color:#fff}.close-btn{background:#e2e8f0;color:#172b4d}.footer{text-align:center;margin-top:24px;color:#7b8794;font-size:11px}@media(max-width:700px){body{padding:10px}main{padding:14px;border-radius:12px}.meta{grid-template-columns:1fr}.summary{width:100%}table{font-size:10px}th,td{padding:8px 4px}.details-cell{font-size:9px}td.money,th.money{white-space:normal}}@media print{body{padding:0;background:#fff}main{max-width:none;border:0;box-shadow:none;padding:0;border-radius:0}.no-print{display:none!important}.table-card{border:1px solid #b9c5d1}}}</style></head><body><main><section class="invoice-head"><div><div class="brand">نظام إدارة الأوردرات</div><div>فاتورة بيع · Hamza Store</div></div><div class="invoice-title">فاتورة</div></section><section class="meta"><div><span>رقم الأوردر</span><b>${escapeHTML(order.orderNumber || '—')}</b></div><div><span>التاريخ</span><b>${escapeHTML(formatDate(order.createdAt))}</b></div><div><span>اسم العميل</span><b>${escapeHTML(order.customerName || '—')}</b></div><div style="grid-column:1/-1"><span>العنوان</span><b>${escapeHTML([order.governorate, order.city, order.address].filter(Boolean).join(' - ') || '—')}</b></div></section><section class="table-card"><table><thead><tr><th>#</th><th>المنتج / العرض</th><th>تفاصيل العرض</th><th class="num">الكمية</th><th class="money">قبل الخصم</th><th class="money">بعد الخصم</th><th class="money">الإجمالي</th></tr></thead><tbody>${invoiceRows || '<tr><td colspan="7">لا توجد أصناف</td></tr>'}</tbody></table></section><section class="summary"><div><span>الإجمالي قبل الخصم</span><b>${moneyValue(originalSubtotal)} ج.م</b></div><div><span>خصم العروض</span><b>${moneyValue(offerDiscount)} ج.م</b></div><div><span>خصم إضافي</span><b>${moneyValue(extraDiscount)} ج.م</b></div><div><span>مصاريف الشحن</span><b>${moneyValue(shippingFee)} ج.م</b></div></section><div class="total"><span>الإجمالي المطلوب</span><span dir="ltr">${moneyValue(grandTotal)} ج.م</span></div><div class="invoice-actions no-print"><button class="print-btn" onclick="window.print()">🖨️ طباعة الفاتورة</button><button class="close-btn" onclick="window.close()">إغلاق</button></div><div class="footer">شكرًا لتعاملكم معنا · تصميم وتنفيذ: اسلام رفعت</div></main></body></html>`);
    popup.document.close();
    const compactPrintStyle = popup.document.createElement('style');
    compactPrintStyle.textContent = `@page{size:A4;margin:8mm}@media print{body{zoom:.82}}`;
    popup.document.head.appendChild(compactPrintStyle);
    const invoiceHead = popup.document.querySelector('.invoice-head');
    if (invoiceHead && logoUrl) { const logo = popup.document.createElement('img'); logo.src = logoUrl; logo.alt = 'Hamza Store'; logo.style.cssText = 'width:72px;height:72px;object-fit:cover;border-radius:12px;border:2px solid #f5a623;margin-left:14px;'; invoiceHead.prepend(logo); }
    popup.focus();
  }

  function offerEditor(offer = null) {
    openModal(offer ? 'تعديل العرض' : 'إنشاء عرض قطاعي جديد', `<form id="retail-offer-form" class="form-grid">
      <div class="form-group"><label>اسم العرض *</label><input name="name" value="${escapeAttr(val(offer, 'name'))}" required></div>
      <div class="form-group"><label>السعر بعد الخصم *</label><input name="price" type="number" min="0" step="0.01" value="${Number(val(offer, 'price', 0)) || 0}" required></div>
      <div class="form-group"><label>السعر قبل الخصم *</label><input name="originalPrice" type="number" min="0" step="0.01" value="${Number(val(offer, 'originalPrice', val(offer, 'price', 0))) || 0}" required><small class="text-muted">سيظهر السعران في الفاتورة.</small></div>
      <div class="form-group"><label>العمولة الافتراضية للمسوق</label><input name="marketerCommission" type="number" min="0" step="0.01" value="${Number(val(offer, 'marketerCommission', 0)) || 0}" placeholder="مثال: 20"><small class="text-muted">تُحسب لكل عرض داخل الأوردر، ويمكن تعديل إجمالي عمولة الأوردر يدويًا.</small></div>
      <div class="form-group full"><label>صورة العرض (رابط)</label><input name="imageUrl" value="${escapeAttr(val(offer, 'imageUrl'))}" placeholder="https://..."></div>
      <div class="form-group full"><label>الوصف والتفاصيل</label><textarea name="description" rows="3">${escapeHTML(val(offer, 'description'))}</textarea></div>
      <div class="form-group full"><div class="order-items-head"><h3>محتويات العرض</h3><button type="button" class="btn btn-outline btn-small" id="retail-add-item">＋ إضافة صنف</button></div><div class="retail-items-editor" id="retail-items-editor">${itemRows(offer?.items || [])}</div><p class="text-muted">اكتب اسم الصنف والمقاس والنوع وعدد القطع والتكلفة الفعلية. التكلفة تظهر للإدارة فقط.</p></div>
      <div class="form-group full"><label class="checkbox-row"><input name="isActive" type="checkbox" ${offer?.isActive !== false ? 'checked' : ''}><span>العرض نشط</span></label></div>
      <div class="form-actions full"><button class="btn btn-primary">حفظ العرض</button><button type="button" class="btn btn-outline" id="retail-cancel-offer">إلغاء</button></div>
    </form>`);
    const editor = document.getElementById('retail-items-editor');
    document.getElementById('retail-add-item').onclick = () => { editor.insertAdjacentHTML('beforeend', itemRows([{ name: '', quantity: 1, unitCost: 0 }])); bindItemRemove(); };
    const bindItemRemove = () => editor.querySelectorAll('[data-remove-retail-item]').forEach(button => { button.onclick = () => { if (editor.children.length > 1) button.closest('[data-retail-item-row]').remove(); }; });
    bindItemRemove();
    document.getElementById('retail-cancel-offer').onclick = closeModal;
    document.getElementById('retail-offer-form').onsubmit = async event => {
      event.preventDefault(); const form = event.currentTarget; if (!form.reportValidity()) return;
      const data = Object.fromEntries(new FormData(form));
      const items = [...editor.querySelectorAll('[data-retail-item-row]')].map(row => ({ name: row.querySelector('[data-item-name]').value.trim(), size: row.querySelector('[data-item-size]').value.trim(), type: row.querySelector('[data-item-type]').value.trim(), quantity: Number(row.querySelector('[data-item-quantity]').value) || 1, unitCost: Number(row.querySelector('[data-item-cost]')?.value || 0) })).filter(item => item.name);
      try { const savedOffer = await Storage.adminRetailOfferAction(offer ? 'update' : 'create', offer?.id, { name: data.name, price: Number(data.price || 0), imageUrl: data.imageUrl || '', description: data.description || '', isActive: data.isActive === 'on', items }); await Storage.setRetailOfferOriginalPrice(savedOffer?.id || offer?.id, data.originalPrice); await Storage.setRetailOfferCommission(savedOffer?.id || offer?.id, data.marketerCommission); closeModal(); showToast('تم حفظ العرض'); await loadOffers(true); RetailOMSApp.showOffers(); }
      catch (error) { console.error(error); showToast(window.friendlyErrorMessage?.(error) || 'تعذر حفظ العرض', 'error'); }
    };
  }

  async function showOffers() {
    if (!admin()) return showToast('هذه الصفحة للإدارة فقط', 'error');
    try { await loadOffers(true); } catch (error) { showToast(window.friendlyErrorMessage?.(error) || 'تعذر تحميل العروض', 'error'); return; }
    const cards = state.offers.length ? state.offers.map(offer => `<div class="retail-offer-admin-row"><div class="retail-offer-thumb">${offer.imageUrl ? `<img src="${escapeAttr(offer.imageUrl)}" alt="">` : '🎁'}</div><div class="retail-offer-admin-info"><b>${escapeHTML(offer.name)}</b><small><s>${money(offer.originalPrice || offer.price)}</s> ${money(offer.price)} بعد الخصم · عمولة المسوق: ${money(offer.marketerCommission)} · ${(offer.items || []).length} أصناف · ${offer.isActive && !offer.isArchived ? 'نشط' : 'متوقف'}</small></div><div class="actions"><button class="action-btn" data-retail-edit="${escapeAttr(offer.id)}">تعديل</button><button class="action-btn" data-retail-toggle="${escapeAttr(offer.id)}">${offer.isActive ? 'إيقاف' : 'تفعيل'}</button>${!offer.isArchived ? `<button class="action-btn danger" data-retail-archive="${escapeAttr(offer.id)}">أرشفة</button>` : '<span class="notice">مؤرشف</span>'}</div></div>`).join('') : '<div class="empty-state">لم يتم إنشاء عروض بعد.</div>';
    mainContent.innerHTML = pageHead('إدارة عروض القطاعي', 'إنشاء وتعديل محتويات وأسعار العروض من لوحة الإدارة.', '<button class="btn btn-primary" id="retail-new-offer">＋ عرض جديد</button>') + `<div class="card"><div class="retail-offers-admin-list">${cards}</div></div>`;
    document.getElementById('retail-new-offer').onclick = () => offerEditor();
    document.querySelectorAll('[data-retail-edit]').forEach(b => b.onclick = () => offerEditor(state.offers.find(o => o.id === b.dataset.retailEdit)));
    document.querySelectorAll('[data-retail-toggle]').forEach(b => b.onclick = async () => { try { await Storage.adminRetailOfferAction('toggle', b.dataset.retailToggle); showToast('تم تغيير حالة العرض'); await showOffers(); } catch (e) { showToast(e.message, 'error'); } });
    document.querySelectorAll('[data-retail-archive]').forEach(b => b.onclick = async () => { if (!confirm('أرشفة العرض؟ سيختفي من الأوردرات الجديدة وتبقى الأوردرات القديمة كما هي.')) return; try { await Storage.adminRetailOfferAction('archive', b.dataset.retailArchive); showToast('تمت أرشفة العرض'); await showOffers(); } catch (e) { showToast(e.message, 'error'); } });
  }

  async function showAddOrder() {
    if (fulfillment()) return showToast('مجهز الشحن لا ينشئ أوردرات', 'error');
    try { await loadOffers(); } catch (error) { showToast(window.friendlyErrorMessage?.(error) || 'تعذر تحميل العروض', 'error'); return; }
    const activeOffers = state.offers.filter(o => o.isActive && !o.isArchived);
    const marketers = admin() ? Storage.getUsers().filter(u => u.role === 'marketer' && u.isActive) : [];
    mainContent.innerHTML = pageHead('إضافة أوردر قطاعي', 'سجّل الطلب بسرعة من الهاتف أو الكمبيوتر، وسيتم تثبيت محتويات العرض داخله.', '<button class="btn btn-outline" id="retail-back-orders">← الأوردرات</button>') + `<div class="card"><form id="retail-add-order-form" class="form-grid">
      <div class="form-group"><label>اسم العميل *</label><input name="customerName" required></div><div class="form-group"><label>رقم الهاتف *</label><input name="phone" type="tel" required></div><div class="form-group"><label>هاتف إضافي</label><input name="alternatePhone" type="tel"></div><div class="form-group"><label>المحافظة</label><input name="governorate"></div><div class="form-group"><label>المركز أو المدينة</label><input name="city"></div><div class="form-group full"><label>العنوان بالتفصيل</label><textarea name="address" rows="2"></textarea></div>
      ${admin() ? `<div class="form-group"><label>المسوق المسؤول</label><select name="marketerId" class="field-control"><option value="">الإدارة</option>${marketers.map(m => `<option value="${escapeAttr(m.id)}">${escapeHTML(m.name)}</option>`).join('')}</select></div>` : ''}
      <div class="form-group full"><h3>العروض المطلوبة</h3><div class="retail-order-offer-picker">${activeOffers.length ? activeOffers.map(o => `<label class="retail-offer-pick"><input type="checkbox" data-retail-offer="${escapeAttr(o.id)}"><span><b>${escapeHTML(o.name)}</b><small>${money(o.price)} · ${(o.items || []).reduce((s, i) => s + Number(i.quantity || 0), 0)} قطعة في العرض</small></span><input type="number" min="1" value="1" data-retail-offer-qty="${escapeAttr(o.id)}" disabled></label>`).join('') : '<div class="notice">لا توجد عروض نشطة. اطلب من الإدارة إنشاء عرض.</div>'}</div></div>
      <div class="form-group full"><div class="order-items-head"><h3>منتج منفرد خارج العروض (اختياري)</h3></div><div class="retail-item-row retail-standalone-row"><input class="field-control" data-standalone-name placeholder="اسم المنتج"><input class="field-control" data-standalone-size placeholder="المقاس"><input class="field-control" data-standalone-type placeholder="النوع"><input class="field-control" data-standalone-quantity type="number" min="1" value="1"><input class="field-control" data-standalone-price type="number" min="0" step="0.01" placeholder="سعر البيع">${admin() ? '<input class="field-control" data-standalone-cost type="number" min="0" step="0.01" placeholder="التكلفة">' : ''}</div></div>
      ${admin() ? `<div class="form-group"><label>الخصم</label><input name="discount" type="number" min="0" step="0.01" value="0"></div><div class="form-group"><label>مصاريف الشحن على العميل</label><input name="shippingFee" type="number" min="0" step="0.01" value="0"></div><div class="form-group"><label>تكلفة الشحن الفعلية</label><input name="shippingCost" type="number" min="0" step="0.01" value="0"></div><div class="form-group"><label>عمولة المسوق على الأوردر</label><input name="marketerCommission" type="number" min="0" step="0.01" placeholder="اتركها فارغة لاستخدام عمولة العروض"><small class="text-muted">يمكنك إدخال 20 أو 30 جنيه يدويًا.</small></div>` : ''}
      <div class="form-group full"><label>ملاحظات الأوردر</label><textarea name="notes" rows="2"></textarea></div><div class="form-group full retail-order-total-box"><span>الإجمالي التقريبي</span><strong id="retail-live-total">0 ج.م</strong></div><div class="form-actions full"><button class="btn btn-primary" type="submit">حفظ أوردر القطاعي</button><button class="btn btn-outline" type="button" id="retail-cancel-add">إلغاء</button></div>
    </form></div>`;
    document.getElementById('retail-back-orders').onclick = () => RetailOMSApp.showOrders(); document.getElementById('retail-cancel-add').onclick = () => RetailOMSApp.showOrders();
    document.querySelectorAll('[data-retail-offer]').forEach(check => check.onchange = () => { const qty = document.querySelector(`[data-retail-offer-qty="${CSS.escape(check.dataset.retailOffer)}"]`); qty.disabled = !check.checked; updateTotal(); });
    const updateTotal = () => { const total = [...document.querySelectorAll('[data-retail-offer]:checked')].reduce((sum, check) => { const offer = activeOffers.find(o => o.id === check.dataset.retailOffer); return sum + Number(offer?.price || 0) * Number(document.querySelector(`[data-retail-offer-qty="${CSS.escape(check.dataset.retailOffer)}"]`)?.value || 1); }, 0) + Number(document.querySelector('[data-standalone-price]')?.value || 0) * Number(document.querySelector('[data-standalone-quantity]')?.value || 1); document.getElementById('retail-live-total').textContent = money(total); };
    document.querySelectorAll('[data-retail-offer-qty],[data-standalone-price],[data-standalone-quantity]').forEach(el => el.oninput = updateTotal);
    document.getElementById('retail-add-order-form').onsubmit = async event => { event.preventDefault(); const form = event.currentTarget; if (!form.reportValidity()) return; const selected = [...document.querySelectorAll('[data-retail-offer]:checked')].map(check => ({ offerId: check.dataset.retailOffer, quantity: Number(document.querySelector(`[data-retail-offer-qty="${CSS.escape(check.dataset.retailOffer)}"]`).value) || 1 })); const standaloneName = document.querySelector('[data-standalone-name]').value.trim(); if (standaloneName) selected.push({ name: standaloneName, size: document.querySelector('[data-standalone-size]').value.trim(), type: document.querySelector('[data-standalone-type]').value.trim(), quantity: Number(document.querySelector('[data-standalone-quantity]').value) || 1, salePrice: Number(document.querySelector('[data-standalone-price]').value) || 0, unitCost: Number(document.querySelector('[data-standalone-cost]')?.value || 0) }); if (!selected.length) return showToast('اختر عرضًا واحدًا أو أضف منتجًا منفردًا', 'warning'); try { showLoading(true); const result = await Storage.createRetailOrder({ ...Object.fromEntries(new FormData(form)), items: selected }); if (admin() && result?.id) { const marketerSelected = Boolean(form.elements.marketerId?.value); const manual = document.querySelector('[name="marketerCommission"]')?.value; const defaultCommission = selected.reduce((sum, item) => sum + Number(activeOffers.find(offer => offer.id === item.offerId)?.marketerCommission || 0) * Number(item.quantity || 1), 0); await Storage.setRetailOrderCommission(result.id, marketerSelected ? (manual === '' || manual == null ? defaultCommission : Number(manual || 0)) : 0); } showToast(`تم حفظ الأوردر ${result.orderNumber}`); RetailOMSApp.showOrders(); } catch (error) { console.error(error); showToast(window.friendlyErrorMessage?.(error) || 'تعذر حفظ الأوردر', 'error'); } finally { showLoading(false); } };
  }

  async function showOrders() {
    try { state.orders = await Storage.getRetailOrders({ status: state.status, from: state.from, to: state.to }); } catch (error) { showToast(window.friendlyErrorMessage?.(error) || 'تعذر تحميل الأوردرات', 'error'); return; }
    const filtered = state.orders.filter(o => !state.search || [o.orderNumber, o.customerName, o.phone, o.marketerName, ...(o.items || []).map(i => i.name)].join(' ').toLowerCase().includes(state.search.toLowerCase()));
    mainContent.innerHTML = pageHead('جميع أوردرات القطاعي', 'البيانات معزولة عن أوردرات الجملة حسب الصلاحية.', `${!fulfillment() ? '<button class="btn btn-primary" id="retail-add-order-list">＋ إضافة أوردر</button>' : ''}${admin() ? '<button class="btn btn-accent" id="retail-print-shipping" disabled>🚚 كشف شحن محدد</button>' : ''}`) + `<div class="card"><div class="filter-bar"><div class="filter-field grow"><label>بحث</label><input id="retail-search" class="field-control" value="${escapeAttr(state.search)}" placeholder="رقم الأوردر أو العميل أو الهاتف"></div><div class="filter-field"><label>الحالة</label><select id="retail-status" class="field-control"><option value="">كل الحالات</option>${statusOptions(state.status)}</select></div><div class="filter-field"><label>من</label><input id="retail-from" class="field-control" type="date" value="${state.from}"></div><div class="filter-field"><label>إلى</label><input id="retail-to" class="field-control" type="date" value="${state.to}"></div></div>${retailTable(filtered)}</div>`;
    document.getElementById('retail-add-order-list')?.addEventListener('click', () => RetailOMSApp.showAddOrder());
    document.getElementById('retail-search').oninput = e => { state.search = e.target.value; RetailOMSApp.showOrders(); }; document.getElementById('retail-status').onchange = e => { state.status = e.target.value; RetailOMSApp.showOrders(); }; document.getElementById('retail-from').onchange = e => { state.from = e.target.value; RetailOMSApp.showOrders(); }; document.getElementById('retail-to').onchange = e => { state.to = e.target.value; RetailOMSApp.showOrders(); }; bindOrderButtons();
  }

  function showOrderDetail(orderId) {
    const order = state.orders.find(o => o.id === orderId); if (!order) return;
    const details = (order.items || []).flatMap(item => (item.details || []).map(d => `<tr><td>${escapeHTML(d.name)}</td><td>${escapeHTML([d.size, d.type].filter(Boolean).join(' · ') || '—')}</td><td>${d.requestedQuantity}</td>${fulfillment() || admin() ? `<td><input class="field-control retail-prepared-input" data-detail-id="${escapeAttr(d.id || '')}" value="${d.preparedQuantity || 0}" type="number" min="0" max="${d.requestedQuantity}"></td>` : ''}</tr>`)).join('');
    openModal(`تفاصيل أوردر ${escapeHTML(order.orderNumber)}`, `<div class="detail-grid"><div class="detail-section"><h3>بيانات العميل</h3>${detail('الاسم', order.customerName)}${detail('الهاتف', order.phone)}${detail('هاتف إضافي', order.alternatePhone || '—')}${detail('المحافظة', order.governorate || '—')}${detail('المدينة', order.city || '—')}${detail('العنوان', order.address || '—')}${detail('المسوق', order.marketerName || 'الإدارة')}${detail('الحالة', statusBadge(order.status))}</div><div class="detail-section"><h3>الإجماليات</h3>${admin() ? `${detail('الإجمالي قبل الخصم', money(order.subtotal))}${detail('الخصم', money(order.discount))}${detail('مصاريف الشحن', money(order.shippingFee))}${detail('التكلفة', money(order.costTotal))}${detail('صافي الربح', money(order.profitTotal))}${detail('عمولة المسوق', money(order.marketerCommission))}` : '<p class="text-muted">البيانات المالية غير متاحة لهذه الصلاحية.</p>'}${detail('التاريخ', formatDate(order.createdAt))}</div></div><div class="detail-section retail-detail-items"><h3>العروض والمكونات الفعلية</h3><table class="data-table"><thead><tr><th>الصنف</th><th>المقاس / النوع</th><th>المطلوب</th>${fulfillment() || admin() ? '<th>تم التجهيز</th>' : ''}</tr></thead><tbody>${details || '<tr><td colspan="4">لا توجد تفاصيل أصناف</td></tr>'}</tbody></table></div><div class="form-actions"><button class="btn btn-outline" id="retail-detail-close">إغلاق</button><button class="btn btn-outline" id="retail-detail-invoice">🧾 طباعة الفاتورة</button>${admin() ? `<select id="retail-detail-status" class="field-control">${statusOptions(order.status)}</select><button class="btn btn-primary" id="retail-save-status">حفظ الحالة</button>` : ''}${fulfillment() || admin() ? '<button class="btn btn-primary" id="retail-save-prepared">حفظ التجهيز</button>' : ''}</div>`);
    document.getElementById('retail-detail-close').onclick = closeModal;
    document.getElementById('retail-detail-invoice').onclick = () => printRetailInvoice(order);
    if (admin()) { const editButton = document.createElement('button'); editButton.className = 'btn btn-outline'; editButton.textContent = 'تعديل بيانات العميل'; document.querySelector('.retail-detail-items')?.parentElement?.querySelector('.form-actions')?.prepend(editButton); editButton.onclick = () => editOrder(order); }
    document.getElementById('retail-save-status')?.addEventListener('click', async () => { try { await Storage.updateRetailOrderStatus(order.id, document.getElementById('retail-detail-status').value); closeModal(); showToast('تم تحديث الحالة'); RetailOMSApp.showOrders(); } catch (e) { showToast(e.message, 'error'); } });
    document.getElementById('retail-save-prepared')?.addEventListener('click', async () => { try { for (const input of document.querySelectorAll('.retail-prepared-input')) if (input.dataset.detailId) await Storage.updateRetailPreparedQuantity(input.dataset.detailId, input.value, false); closeModal(); showToast('تم حفظ كميات التجهيز'); RetailOMSApp.showOrders(); } catch (e) { showToast(e.message, 'error'); } });
  }

  function editOrder(order) {
    openModal('تعديل أوردر القطاعي', `<form id="retail-edit-order-form" class="form-grid"><div class="form-group"><label>اسم العميل</label><input name="customerName" value="${escapeAttr(order.customerName)}" required></div><div class="form-group"><label>الهاتف</label><input name="phone" value="${escapeAttr(order.phone)}" required></div><div class="form-group"><label>هاتف إضافي</label><input name="alternatePhone" value="${escapeAttr(order.alternatePhone || '')}"></div><div class="form-group"><label>المحافظة</label><input name="governorate" value="${escapeAttr(order.governorate || '')}"></div><div class="form-group"><label>المدينة</label><input name="city" value="${escapeAttr(order.city || '')}"></div><div class="form-group full"><label>العنوان</label><textarea name="address">${escapeHTML(order.address || '')}</textarea></div><div class="form-group"><label>الخصم</label><input name="discount" type="number" min="0" step="0.01" value="${Number(order.discount || 0)}"></div><div class="form-group"><label>مصاريف الشحن</label><input name="shippingFee" type="number" min="0" step="0.01" value="${Number(order.shippingFee || 0)}"></div><div class="form-group"><label>تكلفة الشحن</label><input name="shippingCost" type="number" min="0" step="0.01" value="${Number(order.shippingCost || 0)}"></div><div class="form-group"><label>عمولة المسوق</label><input name="marketerCommission" type="number" min="0" step="0.01" value="${Number(order.marketerCommission || 0)}"></div><div class="form-group full"><label>ملاحظات</label><textarea name="notes">${escapeHTML(order.notes || '')}</textarea></div><div class="form-actions full"><button class="btn btn-primary">حفظ التعديل</button><button type="button" class="btn btn-outline" id="retail-edit-cancel">إلغاء</button></div></form>`);
    document.getElementById('retail-edit-cancel').onclick = closeModal;
    document.getElementById('retail-edit-order-form').onsubmit = async event => { event.preventDefault(); try { const payload = Object.fromEntries(new FormData(event.currentTarget)); await Storage.updateRetailOrderAdmin(order.id, payload); await Storage.setRetailOrderCommission(order.id, payload.marketerCommission); closeModal(); showToast('تم تعديل الأوردر'); RetailOMSApp.showOrders(); } catch (error) { showToast(window.friendlyErrorMessage?.(error) || 'تعذر تعديل الأوردر', 'error'); } };
  }

  async function showReports() {
    if (!admin()) return showToast('التقارير المالية للإدارة فقط', 'error');
    let report; try { report = await Storage.getRetailReports({ from: state.from, to: state.to }); } catch (error) { showToast(window.friendlyErrorMessage?.(error) || 'تعذر تحميل التقارير', 'error'); return; }
    let fallback = { orders: 0, newOrders: 0, completedOrders: 0, cancelledOrders: 0, sales: 0, costs: 0, profits: 0, commissions: 0 };
    try { const reportOrders = await Storage.getRetailOrders({ from: state.from, to: state.to }); const totals = retailStats(reportOrders); fallback = { orders: totals.total, newOrders: totals.fresh, completedOrders: totals.done, cancelledOrders: totals.cancelled, sales: totals.sales, costs: totals.costs, profits: totals.profits, commissions: reportOrders.reduce((sum, order) => sum + Number(order.marketerCommission || 0), 0) }; } catch (_) { /* use zero values if the report RPC is the only available source */ }
    const s = { ...fallback, ...(report.summary || {}) };
    Object.keys(fallback).forEach(key => { if (!Number.isFinite(Number(s[key]))) s[key] = fallback[key]; });
    mainContent.innerHTML = pageHead('تقارير ومبيعات القطاعي', 'تقرير مستقل عن الجملة مع المبيعات والتكاليف وصافي الربح والعمولات.', '<button class="btn btn-outline" id="retail-marketer-report">👥 أداء المسوقين</button><button class="btn btn-outline" id="retail-report-refresh">تحديث</button>') + `<div class="card"><div class="filter-bar"><div class="filter-field"><label>من تاريخ</label><input id="retail-report-from" class="field-control" type="date" value="${state.from}"></div><div class="filter-field"><label>إلى تاريخ</label><input id="retail-report-to" class="field-control" type="date" value="${state.to}"></div></div></div><div class="stats-grid retail-stat-grid">${stat('🛒', 'الأوردرات', s.orders)}${stat('🆕', 'الجديدة', s.newOrders, 'warning')}${stat('✅', 'المكتملة', s.completedOrders, 'success')}${stat('🚫', 'الملغاة', s.cancelledOrders, 'danger')}${stat('💰', 'المبيعات', s.sales)}${stat('📦', 'التكاليف', s.costs)}${stat('📈', 'صافي الأرباح', s.profits, 'success')}${stat('💳', 'عمولات المسوقين', s.commissions, 'warning')}</div><div class="retail-report-grid"><div class="card"><div class="card-head"><h2>أكثر العروض مبيعًا</h2></div>${(report.offers || []).length ? `<table class="data-table"><thead><tr><th>العرض</th><th>عدد العروض</th></tr></thead><tbody>${report.offers.map(x => `<tr><td>${escapeHTML(x.name)}</td><td>${n(x.quantity)}</td></tr>`).join('')}</tbody></table>` : '<div class="empty-state">لا توجد بيانات</div>'}</div><div class="card"><div class="card-head"><h2>أداء المسوقين</h2></div>${(report.marketers || []).length ? `<table class="data-table"><thead><tr><th>المسوق</th><th>الأوردرات</th><th>المبيعات</th><th>العمولات</th><th>بعد العمولة</th></tr></thead><tbody>${report.marketers.map(x => `<tr><td>${escapeHTML(x.name)}</td><td>${n(x.orders)}</td><td>${money(x.sales)}</td><td>${money(x.commission)}</td><td>${money(x.netProfit)}</td></tr>`).join('')}</tbody></table>` : '<div class="empty-state">لا توجد بيانات</div>'}</div></div>`;
    document.getElementById('retail-report-from').onchange = e => { state.from = e.target.value; RetailOMSApp.showReports(); }; document.getElementById('retail-report-to').onchange = e => { state.to = e.target.value; RetailOMSApp.showReports(); }; document.getElementById('retail-report-refresh').onclick = () => RetailOMSApp.showReports();
    document.getElementById('retail-marketer-report').onclick = () => RetailOMSApp.showMarketerReports();
  }

  async function showMarketerReports() {
    if (!admin()) return showToast('تقارير المسوقين للإدارة فقط', 'error');
    let report; try { report = await Storage.getRetailReports({ from: state.from, to: state.to }); } catch (error) { showToast(window.friendlyErrorMessage?.(error) || 'تعذر تحميل تقارير المسوقين', 'error'); return; }
    const marketers = report.marketers || [];
    const daily = report.daily || [];
    mainContent.innerHTML = pageHead('أداء مسوقي القطاعي', 'متابعة أوردرات ومبيعات وعمولات كل مسوق في القطاعي.', '<button class="btn btn-outline" id="retail-back-report">← تقارير القطاعي</button>') + `<div class="card"><div class="filter-bar"><div class="filter-field"><label>من تاريخ</label><input id="retail-marketer-from" class="field-control" type="date" value="${state.from}"></div><div class="filter-field"><label>إلى تاريخ</label><input id="retail-marketer-to" class="field-control" type="date" value="${state.to}"></div></div></div><div class="card"><div class="table-wrap"><table class="data-table"><thead><tr><th>المسوق</th><th>الأوردرات</th><th>المبيعات</th><th>العمولات</th><th>بعد العمولة</th></tr></thead><tbody>${marketers.length ? marketers.map(x => `<tr><td>${escapeHTML(x.name || '—')}</td><td>${n(x.orders)}</td><td>${money(x.sales)}</td><td>${money(x.commission)}</td><td>${money(x.netProfit)}</td></tr>`).join('') : '<tr><td colspan="5"><div class="empty-state">لا توجد بيانات لمسوقين في الفترة المحددة</div></td></tr>'}</tbody></table></div></div><div class="card"><div class="card-head"><h2>الأداء اليومي</h2></div><div class="table-wrap"><table class="data-table"><thead><tr><th>اليوم</th><th>الأوردرات</th><th>المبيعات</th><th>الأرباح</th></tr></thead><tbody>${daily.length ? daily.map(x => `<tr><td>${escapeHTML(x.day || '—')}</td><td>${n(x.orders)}</td><td>${money(x.sales)}</td><td>${money(x.profits)}</td></tr>`).join('') : '<tr><td colspan="4"><div class="empty-state">لا توجد بيانات يومية</div></td></tr>'}</tbody></table></div></div>`;
    document.getElementById('retail-back-report').onclick = () => RetailOMSApp.showReports();
    document.getElementById('retail-marketer-from').onchange = e => { state.from = e.target.value; RetailOMSApp.showMarketerReports(); };
    document.getElementById('retail-marketer-to').onchange = e => { state.to = e.target.value; RetailOMSApp.showMarketerReports(); };
  }

  async function showFulfillment() {
    if (!admin() && !fulfillment()) return showToast('هذه الصفحة لمجهز الشحن والإدارة فقط', 'error');
    try { state.orders = await Storage.getRetailOrders(); } catch (error) { showToast(window.friendlyErrorMessage?.(error) || 'تعذر تحميل التجهيز', 'error'); return; }
    const orders = state.orders.filter(o => ['new', 'pending', 'processing', 'prepared'].includes(o.status));
    mainContent.innerHTML = pageHead('تجهيز أوردرات القطاعي', 'الأصناف والكميات الفعلية فقط؛ لا تظهر بيانات التكلفة لمجهز الشحن.', '') + `<div class="card">${retailTable(orders)}</div><div class="card retail-fulfillment-note"><b>تنبيه:</b> بعد تحديث الحالة إلى «قيد التوصيل» يختفي الأوردر من قائمة التجهيز.</div>`; bindOrderButtons();
  }

  window.RetailOMSApp = { showDashboard, showOffers, showAddOrder, showOrders, showReports, showMarketerReports, showFulfillment };
})();
