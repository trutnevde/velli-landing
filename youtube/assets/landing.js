/* Velli landing v2 (светлая версия по макету): переключатель года и месяца, тест покупки и запись событий. */
(function () {
  'use strict';

  /* ===== Настройки теста покупки (менять только здесь) ===== */
  var CONFIG = {
    // Адрес, куда уходят события (POST, JSON в теле). Пусто: события пишутся только в журнал этого браузера.
    // Готовый приёмник для Google Таблицы лежит в tracking/google-apps-script.gs, инструкция в README.md.
    endpoint: '',
    // Метка версии страницы. Её видно в каждом событии, по ней сравнивают варианты цен и текстов.
    variant: 'ru-rub-v2-yt',
    // Номер счётчика Яндекс Метрики, если он подключён на странице. Тогда события станут целями.
    metrikaId: null,
    currency: 'RUB'
  };

  var PLANS = {
    personal: { name: 'Личный', month: 690, year: 3990 },
    duo: { name: 'Пара', month: 990, year: 5490 },
    family: { name: 'Семья', month: 1190, year: 6990 }
  };

  var LOG_KEY = 'velli_test_log';
  var LOG_MAX = 1000;

  /* ---------- хранилище (может быть недоступно в приватном режиме) ---------- */
  function readLS(key) { try { return window.localStorage.getItem(key); } catch (e) { return null; } }
  function writeLS(key, val) { try { window.localStorage.setItem(key, val); } catch (e) { /* нет доступа */ } }
  function readSS(key) { try { return window.sessionStorage.getItem(key); } catch (e) { return null; } }
  function writeSS(key, val) { try { window.sessionStorage.setItem(key, val); } catch (e) { /* нет доступа */ } }
  function rid() { return Math.random().toString(36).slice(2, 10) + Date.now().toString(36).slice(-4); }

  var visitorId = readLS('velli_vid') || rid();
  writeLS('velli_vid', visitorId);
  var sessionId = readSS('velli_sid') || rid();
  writeSS('velli_sid', sessionId);

  /* ---------- контекст визита: откуда пришёл человек ---------- */
  var params = new URLSearchParams(window.location.search);
  var ctx = {
    referrer: document.referrer || '',
    utm_source: params.get('utm_source') || '',
    utm_medium: params.get('utm_medium') || '',
    utm_campaign: params.get('utm_campaign') || '',
    utm_content: params.get('utm_content') || '',
    utm_term: params.get('utm_term') || '',
    lang: navigator.language || '',
    width: window.innerWidth
  };

  function readLog() {
    try { return JSON.parse(readLS(LOG_KEY) || '[]'); } catch (e) { return []; }
  }
  function saveLocal(ev) {
    var log = readLog();
    log.push(ev);
    if (log.length > LOG_MAX) log = log.slice(-LOG_MAX);
    writeLS(LOG_KEY, JSON.stringify(log));
  }

  function send(ev) {
    var body = JSON.stringify(ev);
    try {
      if (navigator.sendBeacon && navigator.sendBeacon(CONFIG.endpoint, new Blob([body], { type: 'text/plain;charset=UTF-8' }))) return;
    } catch (e) { /* пробуем fetch */ }
    try {
      fetch(CONFIG.endpoint, { method: 'POST', mode: 'no-cors', keepalive: true, headers: { 'Content-Type': 'text/plain;charset=UTF-8' }, body: body });
    } catch (e) { /* сеть недоступна */ }
  }

  /**
   * Одно событие уходит в четыре места: журнал этого браузера, консоль, dataLayer (Google Tag Manager)
   * и, если задан CONFIG.endpoint, на сервер. Почта уходит только в журнал и на свой сервер,
   * в счётчики аналитики её не передаём.
   */
  function track(event, data) {
    data = data || {};
    var ev = { ts: new Date().toISOString(), event: event, variant: CONFIG.variant, visitor: visitorId, session: sessionId, page: window.location.pathname };
    var k;
    for (k in ctx) ev[k] = ctx[k];
    for (k in data) ev[k] = data[k];
    saveLocal(ev);

    var pub = {};
    for (k in data) if (k !== 'email' && k !== 'answer') pub[k] = data[k];
    try { console.info('[velli-test]', event, pub); } catch (e) { /* без консоли */ }
    window.dataLayer = window.dataLayer || [];
    var dl = { event: 'velli_' + event, velli_variant: CONFIG.variant };
    for (k in pub) dl[k] = pub[k];
    window.dataLayer.push(dl);
    if (CONFIG.metrikaId && typeof window.ym === 'function') {
      try { window.ym(CONFIG.metrikaId, 'reachGoal', event, pub); } catch (e) { /* счётчик не готов */ }
    }
    if (CONFIG.endpoint) send(ev);
  }

  /* ---------- цены ---------- */
  var billing = 'year';
  function money(v) { return Math.round(v).toLocaleString('ru-RU') + '\u00a0₽'; }
  function priceText(p, b) { return money(p[b]) + (b === 'year' ? ' в год' : ' в месяц'); }

  function renderPrices() {
    var cards = document.querySelectorAll('.plan[data-plan]');
    Array.prototype.forEach.call(cards, function (card) {
      var p = PLANS[card.getAttribute('data-plan')];
      if (!p) return;
      var v = p[billing];
      // за год крупно цена в месяц, под ней зачёркнутая помесячная и сумма за год мелко
      card.querySelector('[data-price]').textContent = money(billing === 'year' ? p.year / 12 : p.month);
      card.querySelector('[data-per]').textContent = '/мес';
      // за год: зачёркнутая помесячная цена и рядом то, что выходит в месяц; помесячно строка пустая
      var strike = '<s><span class="vh">Помесячно за год </span>' + money(p.month * 12) + '</s> <b>' + money(p.year) + '</b> в год';
      card.querySelector('[data-note]').innerHTML = billing === 'year' ? strike : '';
      card.querySelector('[data-buy]').textContent = 'Начать пользоваться';
      var short = card.querySelector('[data-note-short]');
      // цена на человека в месяц, если тарифом пользуются все, на кого он рассчитан (Семья: пятеро)
      var people = Number(card.getAttribute('data-people'));
      var each = people ? money((billing === 'year' ? p.year / 12 : p.month) / people) : '';
      var eachEl = card.querySelector('[data-each]');
      if (eachEl) eachEl.textContent = each;
      if (short) short.innerHTML = billing === 'year' ? strike : '';
    });
    Array.prototype.forEach.call(document.querySelectorAll('[data-billing]'), function (btn) {
      btn.setAttribute('aria-pressed', btn.getAttribute('data-billing') === billing ? 'true' : 'false');
    });
    movePill();
  }

  /* белая подложка переключателя едет под выбранную кнопку */
  var billingBox = document.querySelector('.billing');
  var pill = billingBox && billingBox.querySelector('.billing__pill');
  function movePill() {
    if (!pill) return;
    var on = billingBox.querySelector('[aria-pressed="true"]');
    if (!on) return;
    billingBox.classList.add('has-pill');
    billingBox.style.setProperty('--x', on.offsetLeft + 'px');
    billingBox.style.setProperty('--w', on.offsetWidth + 'px');
  }
  if (pill) {
    window.addEventListener('resize', movePill);
    if (document.fonts && document.fonts.ready) document.fonts.ready.then(movePill);
  }

  Array.prototype.forEach.call(document.querySelectorAll('[data-billing]'), function (btn) {
    btn.addEventListener('click', function () {
      var b = btn.getAttribute('data-billing');
      if (b === billing) return;
      billing = b;
      if (billingBox) billingBox.classList.add('is-ready');
      renderPrices();
      // новая цена проявляется снизу, чтобы было видно, что она поменялась
      if (!window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
        Array.prototype.forEach.call(document.querySelectorAll('.plan'), function (card, i) {
          Array.prototype.forEach.call(card.querySelectorAll('.plan__price, .plan__note, .plan__short, .plan__each'), function (el) {
            if (el.animate) el.animate([{ opacity: 0, transform: 'translateY(8px)' }, { opacity: 1, transform: 'none' }], { duration: 260, delay: i * 40, easing: 'cubic-bezier(.2,.7,.2,1)', fill: 'backwards' });
          });
        });
      }
      track('billing_switch', { billing: billing });
    });
  });

  /* экраны в блоке баллов: на сенсорных экранах нажатый телефон выходит вперёд (с мышью это делает наведение в CSS) */
  if (window.matchMedia('(hover: none)').matches) {
    Array.prototype.forEach.call(document.querySelectorAll('.trio__phone'), function (ph, i, all) {
      ph.addEventListener('click', function () {
        Array.prototype.forEach.call(all, function (o) { o.classList.toggle('is-front', o === ph); });
      });
    });
  }

  /* ---------- окно после кнопки покупки ---------- */
  var dlg = document.getElementById('buy-dialog');
  var form = document.getElementById('buy-form');
  var input = document.getElementById('buy-email');
  var err = document.getElementById('buy-err');
  var current = null; // { plan, plan_name, billing, price, price_text }
  var step = 'form';
  var EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;

  function fill(sel, text) {
    Array.prototype.forEach.call(dlg.querySelectorAll(sel), function (el) { el.textContent = text; });
  }
  function setStep(s) {
    step = s;
    Array.prototype.forEach.call(dlg.querySelectorAll('[data-step]'), function (el) {
      el.hidden = el.getAttribute('data-step') !== s;
    });
    dlg.setAttribute('aria-labelledby', s === 'done' ? 'buy-done-title' : 'buy-title');
  }
  function setKind(kind) {
    Array.prototype.forEach.call(dlg.querySelectorAll('[data-kind]'), function (el) { el.hidden = el.getAttribute('data-kind') !== kind; });
  }
  var STORES = { google_play: 'Google Play', app_store: 'App Store', telegram: 'Telegram' };
  var STORE_SHORT = { google_play: 'Google Play', app_store: 'App Store', telegram: 'Telegram' };
  function openStore(key) {
    if (!STORES[key]) return;
    current = { kind: 'store', store: key };
    track('store_click', { store: key });
    setKind('store');
    fill('[data-dlg-store]', STORES[key]);
    fill('[data-dlg-plan]', STORE_SHORT[key]);
    fill('[data-dlg-price]', 'Ранний доступ');
    showDialog();
  }
  function openBuy(planKey) {
    var p = PLANS[planKey];
    if (!p) return;
    current = { plan: planKey, plan_name: p.name, billing: billing, price: p[billing], currency: CONFIG.currency, price_text: priceText(p, billing) };
    track('buy_click', current);
    setKind('buy');
    fill('[data-dlg-plan]', p.name);
    fill('[data-dlg-price]', current.price_text);
    showDialog();
  }
  function showDialog() {
    input.value = '';
    input.removeAttribute('aria-invalid');
    err.hidden = true;
    setStep('form');
    if (typeof dlg.showModal === 'function') dlg.showModal(); else dlg.setAttribute('open', '');
    if (window.matchMedia && window.matchMedia('(pointer: fine)').matches) input.focus();
  }
  function closeBuy() {
    if (typeof dlg.close === 'function') dlg.close(); else { dlg.removeAttribute('open'); onClose(); }
  }
  function onClose() {
    if (current && current.kind === 'store') track('dialog_close', { store: current.store, step: step });
    else if (current) track('dialog_close', { plan: current.plan, billing: current.billing, price: current.price, step: step });
    current = null;
  }

  Array.prototype.forEach.call(document.querySelectorAll('[data-buy]'), function (btn) {
    btn.addEventListener('click', function () { openBuy(btn.getAttribute('data-buy')); });
  });
  Array.prototype.forEach.call(document.querySelectorAll('[data-store]'), function (btn) {
    btn.addEventListener('click', function () { openStore(btn.getAttribute('data-store')); });
  });
  Array.prototype.forEach.call(dlg.querySelectorAll('[data-close]'), function (btn) {
    btn.addEventListener('click', closeBuy);
  });
  dlg.addEventListener('close', onClose);
  dlg.addEventListener('click', function (e) { if (e.target === dlg) closeBuy(); });
  input.addEventListener('input', function () { err.hidden = true; input.removeAttribute('aria-invalid'); });

  form.addEventListener('submit', function (e) {
    e.preventDefault();
    var v = input.value.trim();
    if (form.elements.company && form.elements.company.value) { setStep('done'); return; } // бот заполнил скрытое поле
    if (!EMAIL_RE.test(v)) {
      err.hidden = false;
      input.setAttribute('aria-invalid', 'true');
      input.focus();
      return;
    }
    if (current.kind === 'store') track('email_submit', { store: current.store, email: v });
    else track('email_submit', { plan: current.plan, plan_name: current.plan_name, billing: current.billing, price: current.price, currency: CONFIG.currency, email: v });
    lastLead = current.kind === 'store' ? { store: current.store } : { plan: current.plan, billing: current.billing, price: current.price };
    fill('[data-dlg-email]', v);
    if (ask) { ask.hidden = false; askInput.value = ''; askThanks.hidden = true; }
    setStep('done');
    if (askInput && window.matchMedia && window.matchMedia('(pointer: fine)').matches) askInput.focus();
  });

  /* необязательный вопрос после почты: с какой цели человек начал бы (ответ уходит только в журнал и на свой сервер) */
  var ask = document.getElementById('ask-form');
  var askInput = document.getElementById('ask-text');
  var askThanks = dlg.querySelector('.dlg__thanks');
  var lastLead = null;
  if (ask) {
    ask.addEventListener('submit', function (e) {
      e.preventDefault();
      var a = askInput.value.trim();
      if (!a) { askInput.focus(); return; }
      var data = { answer: a.slice(0, 300) };
      for (var k in lastLead) data[k] = lastLead[k];
      track('goal_answer', data);
      ask.hidden = true;
      askThanks.hidden = false;
      var done = dlg.querySelector('[data-step="done"] [data-close]');
      if (done) done.focus();
    });
  }

  /* ---------- прочие события воронки ---------- */
  Array.prototype.forEach.call(document.querySelectorAll('[data-cta]'), function (a) {
    a.addEventListener('click', function () { track('cta_click', { where: a.getAttribute('data-cta') }); });
  });
  Array.prototype.forEach.call(document.querySelectorAll('.qa details'), function (d) {
    d.addEventListener('toggle', function () {
      if (d.open) track('faq_open', { question: d.querySelector('summary').textContent.trim() });
    });
  });
  var plansEl = document.querySelector('.plans');
  if (plansEl && 'IntersectionObserver' in window) {
    var seen = false;
    var io = new IntersectionObserver(function (entries) {
      if (!seen && entries[0] && entries[0].isIntersecting) {
        seen = true;
        track('pricing_seen', { billing: billing });
        io.disconnect();
      }
    }, { threshold: 0.35 });
    io.observe(plansEl);
  }

  /* ---------- шапка: на первом экране своё меню поверх фото, общая полоса появляется после него ---------- */
  var heroEl = document.querySelector('.hero');
  if (heroEl && 'IntersectionObserver' in window) {
    new IntersectionObserver(function (entries) {
      document.documentElement.classList.toggle('is-past-hero', !entries[0].isIntersecting);
    }, { rootMargin: '-72px 0px 0px 0px', threshold: 0 }).observe(heroEl);
  } else {
    document.documentElement.classList.add('is-past-hero');
  }

  /* ---------- шапка: меню на телефоне и подсветка текущего раздела ---------- */
  var header = document.getElementById('header');
  var burger = header && header.querySelector('.header__burger');
  function setMenu(open) {
    if (!header || !burger) return;
    header.classList.toggle('is-open', open);
    burger.setAttribute('aria-expanded', open ? 'true' : 'false');
  }
  if (burger) {
    burger.addEventListener('click', function () { setMenu(!header.classList.contains('is-open')); });
    Array.prototype.forEach.call(header.querySelectorAll('.nav a'), function (a) { a.addEventListener('click', function () { setMenu(false); }); });
    document.addEventListener('click', function (e) { if (!header.contains(e.target)) setMenu(false); });
    document.addEventListener('keydown', function (e) { if (e.key === 'Escape') setMenu(false); });
  }
  var navLinks = header ? Array.prototype.slice.call(header.querySelectorAll('.nav a[href^="#"]')) : [];
  if (navLinks.length && 'IntersectionObserver' in window) {
    // раздел считается текущим, когда пересекает середину экрана
    var spy = new IntersectionObserver(function (entries) {
      entries.forEach(function (en) {
        if (!en.isIntersecting) return;
        var id = en.target.id;
        navLinks.forEach(function (a) { a.setAttribute('aria-current', a.getAttribute('href') === '#' + id ? 'true' : 'false'); });
      });
    }, { rootMargin: '-50% 0px -50% 0px' });
    Array.prototype.forEach.call(document.querySelectorAll('main > section[id], #start'), function (sec) { spy.observe(sec); });
  }

  /* ---------- узкие экраны: ряды карточек листаются вбок, под ними точки ---------- */
  Array.prototype.forEach.call(document.querySelectorAll('[data-carousel]'), function (row) {
    var items = Array.prototype.slice.call(row.children);
    if (items.length < 2) return;
    var dots = document.createElement('div');
    dots.className = 'dots';
    var btns = items.map(function (_, i) {
      var b = document.createElement('button');
      b.type = 'button';
      b.setAttribute('aria-label', 'Card ' + (i + 1) + ' of ' + items.length);
      dots.appendChild(b);
      return b;
    });
    row.insertAdjacentElement('afterend', dots);
    // порядок на экране может отличаться от порядка в разметке (CSS order), поэтому сортируем по положению
    function visual() {
      return items.slice().sort(function (a, b) { return a.getBoundingClientRect().left - b.getBoundingClientRect().left; });
    }
    btns.forEach(function (b, i) {
      b.addEventListener('click', function () {
        visual()[i].scrollIntoView({ behavior: 'smooth', block: 'nearest', inline: 'start' });
      });
    });
    var ticking = false;
    function update() {
      ticking = false;
      var start = row.getBoundingClientRect().left + parseFloat(getComputedStyle(row).paddingLeft || 0);
      var best = 0;
      var bestD = Infinity;
      visual().forEach(function (el, i) {
        var d = Math.abs(el.getBoundingClientRect().left - start);
        if (d < bestD) { bestD = d; best = i; }
      });
      btns.forEach(function (b, i) { b.setAttribute('aria-current', i === best ? 'true' : 'false'); });
    }
    row.addEventListener('scroll', function () { if (!ticking) { ticking = true; window.requestAnimationFrame(update); } }, { passive: true });
    window.addEventListener('resize', update);
    update();
  });

  /* ---------- записи приложения: грузятся и играют, только когда видны ---------- */
  var reduceMotion = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  var heroVideo = document.querySelector('.screen__video');
  if (heroVideo && reduceMotion) { heroVideo.removeAttribute('autoplay'); heroVideo.pause(); }
  var lazyVideos = Array.prototype.slice.call(document.querySelectorAll('video[data-src]'));
  function playSafe(v) { if (reduceMotion) return; var p = v.play(); if (p && p.catch) p.catch(function () { /* автозапуск запрещён */ }); }
  var allVideos = heroVideo ? lazyVideos.concat([heroVideo]) : lazyVideos;
  function visibleShare(el) {
    var r = el.getBoundingClientRect();
    if (!r.width || !r.height) return 0;
    var h = Math.min(r.bottom, window.innerHeight) - Math.max(r.top, 0);
    var w = Math.min(r.right, window.innerWidth) - Math.max(r.left, 0);
    return h <= 0 || w <= 0 ? 0 : Math.min(h / r.height, w / r.width);
  }
  var vTick = false;
  function checkVideos() {
    vTick = false;
    allVideos.forEach(function (v) {
      if (visibleShare(v) >= 0.4) {
        if (v.hasAttribute('data-src') && !v.getAttribute('src')) { v.setAttribute('src', v.getAttribute('data-src')); v.load(); }
        if (v.paused) playSafe(v);
      } else if (!v.paused) v.pause();
    });
  }
  function queueVideos() { if (!vTick) { vTick = true; window.requestAnimationFrame(checkVideos); } }
  window.addEventListener('scroll', queueVideos, { passive: true });
  window.addEventListener('resize', queueVideos);
  Array.prototype.forEach.call(document.querySelectorAll('[data-carousel]'), function (row) { row.addEventListener('scroll', queueVideos, { passive: true }); });
  setTimeout(checkVideos, 300);

  /* ---------- как работает: шаги переключают одну крупную запись ----------
     Запись шага доигрывает и сама переходит к следующему шагу; клик по шагу включает его запись.
     Линия под текущим шагом заливается синим по мере ролика (каждый кадр, только transform). */
  var tabList = document.querySelector('[data-tabs]');
  var tabVideo = document.querySelector('[data-tab-video]');
  if (tabList && tabVideo) {
    var tabBtns = Array.prototype.slice.call(tabList.querySelectorAll('[data-tab]'));
    var tabItems = tabBtns.map(function (b) { return b.parentNode; });
    var tabDesc = document.querySelector('.how__desc');
    var curTab = 0;
    var tabRaf = 0;
    var setTab = function (i, fromUser) {
      curTab = i;
      tabBtns.forEach(function (b, k) {
        b.setAttribute('aria-selected', k === i ? 'true' : 'false');
        b.classList.toggle('is-active', k === i);
        tabItems[k].classList.toggle('is-done', k < i);
        tabItems[k].style.setProperty('--p', k < i ? '1' : '0');
      });
      var b = tabBtns[i];
      if (tabDesc) tabDesc.textContent = b.querySelector('.tab__text').textContent;
      tabVideo.setAttribute('poster', b.getAttribute('data-poster'));
      tabVideo.setAttribute('aria-label', b.getAttribute('data-label'));
      tabVideo.setAttribute('data-src', b.getAttribute('data-src'));
      if (tabVideo.getAttribute('src') || fromUser) {
        tabVideo.setAttribute('src', b.getAttribute('data-src'));
        tabVideo.load();
        if (visibleShare(tabVideo) >= 0.4) playSafe(tabVideo);
      }
    };
    var tick = function () {
      if (tabVideo.duration) tabItems[curTab].style.setProperty('--p', String(Math.min(1, tabVideo.currentTime / tabVideo.duration)));
      tabRaf = window.requestAnimationFrame(tick);
    };
    tabBtns.forEach(function (b, k) { b.addEventListener('click', function () { setTab(k, true); }); });
    tabVideo.addEventListener('play', function () { window.cancelAnimationFrame(tabRaf); tabRaf = window.requestAnimationFrame(tick); });
    tabVideo.addEventListener('pause', function () { window.cancelAnimationFrame(tabRaf); });
    tabVideo.addEventListener('ended', function () { window.cancelAnimationFrame(tabRaf); setTab((curTab + 1) % tabBtns.length, false); });
    setTab(0, false);
  }

  /* ---------- появление блоков при прокрутке ----------
     data-reveal: дети блока появляются по очереди, data-reveal-self: сам элемент.
     То, что уже на экране при загрузке, не прячем, чтобы ничего не мигало. */
  if (!reduceMotion && 'IntersectionObserver' in window) {
    var revealItems = function (el) { return el.hasAttribute('data-reveal-self') ? [el] : Array.prototype.slice.call(el.children); };
    var revealIO = new IntersectionObserver(function (entries) {
      entries.forEach(function (en) {
        if (!en.isIntersecting) return;
        revealIO.unobserve(en.target);
        revealItems(en.target).forEach(function (it, i) {
          it.classList.add('in');
          // после появления убираем служебные классы, чтобы не мешали наведению и переходам
          setTimeout(function () { it.classList.remove('rv', 'in'); it.style.removeProperty('--i'); }, 650 + Math.min(i, 6) * 60);
        });
      });
    }, { rootMargin: '0px 0px -12% 0px', threshold: 0.15 });
    Array.prototype.forEach.call(document.querySelectorAll('[data-reveal], [data-reveal-self]'), function (el) {
      var r = el.getBoundingClientRect();
      if (r.top < window.innerHeight && r.bottom > 0) return;
      revealItems(el).forEach(function (it, i) { it.classList.add('rv'); it.style.setProperty('--i', String(Math.min(i, 6))); });
      revealIO.observe(el);
    });
  }

  /* ---------- версия youtube: цифры по сферам жизни раскрываются по кнопке ---------- */
  Array.prototype.forEach.call(document.querySelectorAll('[data-stakes]'), function (box) {
    var btn = box.querySelector('.stakes__toggle');
    var body = box.querySelector('.stakes__body');
    btn.addEventListener('click', function () {
      var open = !box.classList.contains('is-open');
      box.classList.toggle('is-open', open);
      btn.setAttribute('aria-expanded', open ? 'true' : 'false');
      if (open) body.removeAttribute('inert'); else body.setAttribute('inert', '');
      if (open) track('stakes_open', {});
    });
  });

  /* ---------- версия youtube: сноски свёрнуты в подвале, ссылка на сноску их раскрывает ---------- */
  document.addEventListener('click', function (e) {
    var a = e.target.closest && e.target.closest('a[href^="#src-"]');
    var box = document.querySelector('details.srcs');
    if (a && box) box.open = true;
  });

  /* ---------- состав тарифа: на ПК всегда открыт, на телефоне свёрнут ---------- */
  var mqPlans = window.matchMedia('(max-width: 760px)');
  var incl = document.querySelectorAll('details.incl');
  function syncIncl() {
    Array.prototype.forEach.call(incl, function (d) { d.open = true; }); // версия youtube: состав виден и на телефоне
  }
  Array.prototype.forEach.call(incl, function (d) {
    d.addEventListener('toggle', function () {
      if (mqPlans.matches && d.open) track('plan_details_open', { plan: d.closest('.plan').getAttribute('data-plan'), billing: billing });
    });
  });
  var inclNarrow = mqPlans.matches;
  syncIncl();
  function onPlansMq() { if (mqPlans.matches !== inclNarrow) { inclNarrow = mqPlans.matches; syncIncl(); } }
  if (mqPlans.addEventListener) mqPlans.addEventListener('change', onPlansMq);
  else if (mqPlans.addListener) mqPlans.addListener(onPlansMq);
  window.addEventListener('resize', onPlansMq);

  renderPrices();
  if (window.location.hash !== '#test-log') track('view', {});

  /* ---------- журнал теста этого браузера: index.html#test-log ---------- */
  function esc(s) {
    return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c];
    });
  }
  var COLS = ['ts', 'event', 'variant', 'visitor', 'session', 'plan', 'billing', 'price', 'currency', 'email', 'answer', 'step', 'where', 'question', 'plan_name', 'store', 'utm_source', 'utm_medium', 'utm_campaign', 'utm_content', 'utm_term', 'referrer', 'lang', 'width', 'page'];

  function csv(log) {
    var lines = [COLS.join(',')];
    log.forEach(function (ev) {
      lines.push(COLS.map(function (c) {
        var v = ev[c] == null ? '' : String(ev[c]);
        return /[",\n]/.test(v) ? '"' + v.replace(/"/g, '""') + '"' : v;
      }).join(','));
    });
    return lines.join('\n');
  }

  function uniq(log, event) {
    var s = {};
    log.forEach(function (ev) { if (ev.event === event) s[ev.visitor] = 1; });
    return Object.keys(s).length;
  }

  function showLog() {
    var log = readLog();
    var visitors = uniq(log, 'view');
    var buyers = uniq(log, 'buy_click');
    var emails = log.filter(function (ev) { return ev.event === 'email_submit'; }).length;
    var clicks = log.filter(function (ev) { return ev.event === 'buy_click'; });
    var storeCount = { google_play: 0, app_store: 0, telegram: 0 };
    log.forEach(function (ev) { if (ev.event === 'store_click' && ev.store in storeCount) storeCount[ev.store]++; });
    var pct = function (a, b) { return b ? Math.round((a / b) * 1000) / 10 + '%' : '–'; };
    var byPlan = {};
    log.forEach(function (ev) {
      if (ev.event !== 'buy_click' && ev.event !== 'email_submit') return;
      var key = (ev.plan || '?') + ' · ' + (ev.billing || '?');
      byPlan[key] = byPlan[key] || { clicks: 0, emails: 0, price: ev.price };
      if (ev.event === 'buy_click') byPlan[key].clicks++; else byPlan[key].emails++;
    });

    var box = document.getElementById('test-log');
    if (!box) {
      box = document.createElement('dialog');
      box.id = 'test-log';
      box.className = 'dlg log';
      box.setAttribute('aria-labelledby', 'log-title');
      document.body.appendChild(box);
      box.addEventListener('close', function () {
        if (window.location.hash === '#test-log') history.replaceState(null, '', window.location.pathname + window.location.search);
      });
    }
    var planRows = Object.keys(byPlan).sort().map(function (k) {
      var r = byPlan[k];
      return '<tr><td>' + esc(k) + '</td><td>' + esc(r.price) + '</td><td>' + r.clicks + '</td><td>' + r.emails + '</td></tr>';
    }).join('') || '<tr><td colspan="4">Кликов по кнопкам покупки пока нет.</td></tr>';
    var recent = log.slice(-150).reverse().map(function (ev) {
      return '<tr><td>' + esc(String(ev.ts).replace('T', ' ').slice(0, 19)) + '</td><td>' + esc(ev.event) + '</td><td>' + esc(ev.event === 'goal_answer' ? ev.answer : (ev.plan || ev.store || ev.where || ev.question || '')) + '</td><td>' + esc(ev.billing || '') + '</td><td>' + esc(ev.price || '') + '</td><td>' + esc(ev.email || '') + '</td><td>' + esc(ev.utm_source || '') + '</td></tr>';
    }).join('') || '<tr><td colspan="7">Событий пока нет.</td></tr>';

    box.innerHTML =
      '<div class="dlg__inner">' +
        '<div class="dlg__top"><h2 id="log-title">Журнал теста покупки</h2><button class="dlg__close" type="button" data-log-close aria-label="Закрыть"><svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round" aria-hidden="true"><path d="M6 6l12 12M18 6L6 18"/></svg></button></div>' +
        '<p>Здесь события только из этого браузера. Цифры по всем посетителям собираются там, куда указывает <code>CONFIG.endpoint</code> в <code>assets/landing.js</code>. Сейчас отправка ' + (CONFIG.endpoint ? 'включена: ' + esc(CONFIG.endpoint) : 'выключена, адрес не задан') + '. Версия страницы: ' + esc(CONFIG.variant) + '.</p>' +
        '<div class="log__grid">' +
          '<div><b>' + visitors + '</b>посетителей</div>' +
          '<div><b>' + uniq(log, 'pricing_seen') + '</b>дошли до цен</div>' +
          '<div><b>' + clicks.length + '</b>кликов "Buy" (' + buyers + ' чел.)</div>' +
          '<div><b>' + emails + '</b>оставили почту</div>' +
          '<div><b>' + (storeCount.google_play + storeCount.app_store + storeCount.telegram) + '</b>кнопки магазинов: Google Play ' + storeCount.google_play + ', App Store ' + storeCount.app_store + ', Telegram ' + storeCount.telegram + '</div>' +
          '<div><b>' + pct(buyers, visitors) + '</b>кликнули "Buy" из посетителей</div>' +
          '<div><b>' + pct(emails, clicks.length) + '</b>оставили почту после клика</div>' +
        '</div>' +
        '<div class="log__scroll"><table><thead><tr><th>Тариф и период</th><th>Цена, $</th><th>Клики</th><th>Почты</th></tr></thead><tbody>' + planRows + '</tbody></table></div>' +
        '<div class="log__scroll"><table><thead><tr><th>Время (UTC)</th><th>Событие</th><th>Что</th><th>Период</th><th>Цена</th><th>Почта</th><th>utm_source</th></tr></thead><tbody>' + recent + '</tbody></table></div>' +
        '<div class="log__actions"><button class="btn btn--primary" type="button" data-log-csv>Скачать CSV</button><button class="btn btn--ghost" type="button" data-log-clear>Очистить журнал</button><button class="btn btn--ghost" type="button" data-log-close>Закрыть</button></div>' +
      '</div>';

    Array.prototype.forEach.call(box.querySelectorAll('[data-log-close]'), function (b) { b.addEventListener('click', function () { box.close(); }); });
    box.querySelector('[data-log-csv]').addEventListener('click', function () {
      var blob = new Blob(['﻿' + csv(readLog())], { type: 'text/csv;charset=utf-8' });
      var a = document.createElement('a');
      a.href = URL.createObjectURL(blob);
      a.download = 'velli-test-log-' + new Date().toISOString().slice(0, 10) + '.csv';
      document.body.appendChild(a);
      a.click();
      setTimeout(function () { URL.revokeObjectURL(a.href); a.remove(); }, 500);
    });
    box.querySelector('[data-log-clear]').addEventListener('click', function () {
      if (window.confirm('Удалить все события из журнала этого браузера?')) { writeLS(LOG_KEY, '[]'); box.close(); showLog(); }
    });
    if (!box.open) { if (typeof box.showModal === 'function') box.showModal(); else box.setAttribute('open', ''); }
  }

  function checkHash() { if (window.location.hash === '#test-log') showLog(); }
  window.addEventListener('hashchange', checkHash);
  checkHash();
})();
