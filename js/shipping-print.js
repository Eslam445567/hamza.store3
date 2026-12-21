(function () {
  'use strict';

  window.printShippingOrders = (orders, options = {}) => {
    const validOrders = (orders || []).filter(Boolean);
    if (!validOrders.length) return showToast('حدد أوردرًا واحدًا على الأقل', 'warning');
    const includeCosts = Boolean(options.includeCosts);
    const title = options.title || 'كشف شحن الأوردرات';
    const logoUrl = window.getAppLogoUrl();
    const amount = order => Number(order.saleTotal != null ? order.saleTotal : Number(order.salePrice || 0) * Number(order.quantity || 1));
    const cost = order => Number(order.costTotal || 0);
    const shippingCost = order => Number(order.shippingCost || 0);
    const customerName = order => order.customerName || order.clientName || '—';
    const phone = order => order.phone || order.clientPhone || '—';
    const address = order => [order.governorate, order.city, order.clientAddress || order.address].filter(Boolean).join(' - ') || '—';
    const items = order => {
      const source = Array.isArray(order.items) && order.items.length ? order.items : [{ name: order.productName, productName: order.productName, quantity: order.quantity }];
      return source.map(item => `<li><span>${escapeHTML(item.name || item.productName || 'منتج')}</span><b>× ${Math.max(1, Number(item.quantity) || 1)}</b></li>`).join('');
    };
    const sections = validOrders.map((order, index) => `<section class="shipping-order"><div class="shipping-order-head"><strong>${index + 1}. ${escapeHTML(customerName(order))}</strong><span>أوردر ${escapeHTML(order.orderNumber || order.id || '—')}</span></div><div class="shipping-meta"><div><span>الهاتف</span><b dir="ltr">${escapeHTML(phone(order))}</b></div><div><span>العنوان</span><b>${escapeHTML(address(order))}</b></div></div><ul>${items(order)}</ul><div class="shipping-notes"><b>ملاحظات:</b> ${escapeHTML(order.notes || 'لا توجد ملاحظات')}</div><div class="shipping-total"><b>الإجمالي: ${formatCurrency(amount(order))} ج.م</b>${includeCosts ? `<span>تكلفة الأوردر: ${formatCurrency(cost(order))} ج.م · تكلفة الشحن: ${formatCurrency(shippingCost(order))} ج.م</span>` : ''}</div></section>`).join('');
    const popup = window.open('', '_blank', 'width=900,height=1000');
    if (!popup) return showToast('اسمح بالنوافذ المنبثقة لطباعة كشف الشحن', 'warning');
    popup.document.write(`<!doctype html><html lang="ar" dir="rtl"><head><meta charset="utf-8"><title>${escapeHTML(title)}</title><style>*{box-sizing:border-box}body{margin:0;padding:28px;background:#f4f7fb;color:#172b4d;font-family:Tahoma,Arial,sans-serif}main{max-width:820px;margin:auto;background:#fff;padding:25px;border:1px solid #d9e2ec;border-radius:16px}.shipping-head{display:flex;justify-content:space-between;align-items:center;border-bottom:3px solid #1e3a5f;padding-bottom:15px}.shipping-head h1{margin:0;font-size:24px}.shipping-head span{color:#6b7280;font-size:12px}.shipping-order{border:1px solid #cfdbe8;border-right:4px solid #1e3a5f;border-radius:12px;padding:13px;margin-top:14px;break-inside:avoid}.shipping-order-head{display:flex;justify-content:space-between;gap:12px;border-bottom:1px dashed #d9e2ec;padding-bottom:8px;margin-bottom:9px}.shipping-order-head strong{font-size:16px}.shipping-order-head span{font-size:11px;color:#6b7280}.shipping-meta{display:grid;grid-template-columns:1fr 2fr;gap:8px;margin-bottom:8px}.shipping-meta div{padding:7px 9px;background:#f7f9fc;border:1px solid #e5ebf2;border-radius:7px}.shipping-meta span{display:block;color:#6b7280;font-size:10px;margin-bottom:3px}.shipping-meta b{font-size:11px}.shipping-order ul{list-style:none;padding:0;margin:8px 0;border-top:1px solid #edf1f5}.shipping-order li{display:flex;justify-content:space-between;padding:6px 2px;border-bottom:1px solid #edf1f5;font-size:12px}.shipping-notes{font-size:11px;color:#53657a;margin-top:8px}.shipping-total{display:flex;justify-content:space-between;gap:10px;margin-top:10px;padding:9px 11px;background:#fff7e4;border:1px solid #f2ca71;border-radius:8px;font-size:12px}.actions{display:flex;justify-content:center;gap:10px;margin-top:22px}.actions button{border:0;border-radius:8px;padding:10px 18px;font:inherit;font-weight:700;cursor:pointer}.print-btn{background:#1e3a5f;color:#fff}.close-btn{background:#e2e8f0;color:#172b4d}.footer{text-align:center;color:#7b8794;font-size:11px;margin-top:20px}@media print{body{padding:0;background:#fff}main{max-width:none;border:0;border-radius:0;padding:0}.actions{display:none!important}.shipping-order{margin-top:9px;padding:9px}.shipping-order-head{margin-bottom:6px}.shipping-meta{gap:5px}.shipping-order li{padding:4px 2px}.shipping-total{margin-top:6px;padding:6px 8px}}</style></head><body><main><div class="shipping-head"><h1>${escapeHTML(title)}</h1><span>${validOrders.length} أوردر</span></div>${sections}<div class="actions"><button class="print-btn" onclick="window.print()">🖨️ طباعة الكشف</button><button class="close-btn" onclick="window.close()">إغلاق</button></div><div class="footer">كشف شحن وتجهيز — Hamza Store</div></main></body></html>`);
    popup.document.close();
    const head = popup.document.querySelector('.shipping-head');
    if (head && logoUrl) { const logo = popup.document.createElement('img'); logo.src = logoUrl; logo.alt = 'Hamza Store'; logo.style.cssText = 'width:64px;height:64px;object-fit:cover;border-radius:12px;border:2px solid #f5a623;margin-left:12px;'; head.prepend(logo); }
    popup.focus();
  };
})();
