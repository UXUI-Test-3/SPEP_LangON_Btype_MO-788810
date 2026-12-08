/* LangON 앱 프로토타입 — 화면 전환과 상호작용
 * 화면 조각(screens/*.html)이 붙인 data-* 훅만 사용한다.
 * 모션 어휘는 랜딩 v3와 같다: 줄 단위 마스크 상승, 아이브로우 좌→우, 원형 확장, 3D 오브젝트 부유.
 */
(() => {
  'use strict';

  const FLOW = [
    ['splash', 'B-01', '스플래시'],
    ['gate', 'B-02', '게이트'],
    ['q1', 'B-03', '온보딩 Q1 · 목적'],
    ['q2', 'B-04', '온보딩 Q2 · 상황'],
    ['q3', 'B-05', '온보딩 Q3 · 대화'],
    ['q4', 'B-06', '온보딩 Q4 · 톤'],
    ['loading', 'B-07', '코스 생성 로딩'],
    ['course', 'B-08', '추천 코스'],
    ['signup', 'B-09', '회원가입 수단'],
    ['terms', 'B-10', '약관 동의'],
    ['lesson', '11', '샘플 레슨 안내'],
    ['chat', '12', '샘플 가이드챗'],
  ];
  const ONBOARDING = ['q1', 'q2', 'q3', 'q4'];
  const SPLASH_HOLD = 1.2; // 로고 인트로가 끝난 뒤 머무는 시간
  const LOADING_SECONDS = 3.2;
  const CHAT_GAP = 0.9;

  const $ = (s, r = document) => r.querySelector(s);
  const $$ = (s, r = document) => Array.from(r.querySelectorAll(s));
  const scr = (key) => $(`.scr[data-screen="${key}"]`);
  const device = $('#device');

  if (matchMedia('(prefers-reduced-motion: reduce)').matches) gsap.globalTimeline.timeScale(6);

  const state = { cur: null, stack: [], busy: false, running: [], tl: null, finish: null };

  /* ---------- 진입 모션 ---------- */
  const hooks = (el, a) => $$(`[data-a="${a}"]`, el);
  const lines = (el) => $$('[data-a="title"] .ln > span', el);
  const progressP = (bar) => parseFloat(getComputedStyle(bar).getPropertyValue('--p')) || 0;

  function setProgress(bar, from) {
    const to = parseFloat(bar.dataset.p ?? progressP(bar));
    bar.dataset.p = to;
    const o = { p: from };
    return gsap.to(o, {
      p: to, duration: 0.7, ease: 'power2.out',
      onStart: () => bar.style.setProperty('--p', from),
      onUpdate: () => bar.style.setProperty('--p', o.p),
    });
  }

  function enter(el, { skipHero = false, prevP = 0, delay = 0 } = {}) {
    // CTA는 투명도를 애니메이션하지 않으므로, 남아 있을 수 있는 숨김 상태를 먼저 지운다
    gsap.set($$('[data-cta]', el), { clearProps: 'opacity,visibility' });
    const tl = gsap.timeline({ delay });
    const hero = hooks(el, 'hero');
    if (hero.length && !skipHero) {
      tl.fromTo(hero, { scale: 1.08, transformOrigin: '50% 0%' }, { scale: 1, duration: 1.1, ease: 'power3.out' }, 0);
    }
    tl.fromTo(hooks(el, 'eyebrow'), { autoAlpha: 0, x: -16 }, { autoAlpha: 1, x: 0, duration: 0.5, ease: 'power3.out' }, 0.05)
      .fromTo(lines(el), { yPercent: 112 }, { yPercent: 0, duration: 0.7, stagger: 0.07, ease: 'power3.out' }, 0.1);
    // 비활성 CTA는 CSS opacity로 표현되므로 투명도는 건드리지 않고 위치만 움직인 뒤 인라인 값을 지운다
    const ups = hooks(el, 'up');
    const step = Math.min(0.05, 0.35 / Math.max(ups.length, 1)); // 항목이 많아도 1초 안에 다 올라오게
    ups.forEach((u, i) => {
      const isCta = u.hasAttribute('data-cta');
      const fromV = isCta ? { y: 24 } : { autoAlpha: 0, y: 24 };
      const toV = isCta
        ? { y: 0, duration: 0.55, ease: 'power2.out', clearProps: 'transform' }
        : { autoAlpha: 1, y: 0, duration: 0.55, ease: 'power2.out', clearProps: 'opacity,visibility,transform' };
      tl.fromTo(u, fromV, toV, 0.2 + i * step);
    });
    hooks(el, 'progress').forEach((bar) => tl.add(setProgress(bar, prevP), 0.15));
    hooks(el, 'float').forEach((f) => tl.fromTo(f, { scale: 0.85, autoAlpha: 0 }, { scale: 1, autoAlpha: 1, duration: 0.9, ease: 'back.out(1.6)' }, 0.1));
    return tl;
  }

  function leaveContent(el) {
    return gsap.timeline()
      .to(lines(el), { yPercent: -120, duration: 0.28, stagger: 0.03, ease: 'power2.in' }, 0)
      .to(hooks(el, 'eyebrow'), { autoAlpha: 0, y: -12, duration: 0.22, ease: 'power2.in' }, 0)
      .to(hooks(el, 'up'), { autoAlpha: 0, y: -12, duration: 0.22, stagger: 0.015, ease: 'power2.in' }, 0);
  }

  function resetContent(el) {
    gsap.set([...hooks(el, 'eyebrow'), ...hooks(el, 'up')], { clearProps: 'opacity,visibility,transform' });
    gsap.set(lines(el), { yPercent: 0 });
  }

  /* ---------- 전환 종류 ---------- */
  function pickKind(from, to, back) {
    if (!from) return 'cut';
    if (to === 'terms') return 'sheet';
    if (from === 'terms' && back) return 'unsheet';
    if (ONBOARDING.includes(from) && ONBOARDING.includes(to)) return 'morph';
    // 화면 전체를 밀어내지 않고, 내용이 빠진 뒤 다음 화면이 겹쳐 떠오르는 방식
    return 'fade';
  }

  // 떠다니기·흔들림 같은 무한 반복 모션. 숨은 화면의 것까지 계속 돌면 큰 3D 이미지를
  // 매 프레임 다시 그려 전환이 끊기므로, 화면이 보일 때만 돌린다.
  const loops = [];
  function addLoop(tween, el) {
    tween.scr = (el || tween.targets()[0]).closest('.scr'); // 타임라인은 대상 요소를 직접 넘긴다
    if (!tween.scr.classList.contains('is-active')) tween.pause();
    loops.push(tween);
  }
  const setLoops = (el, on) => loops.forEach((t) => { if (t.scr === el) (on ? t.resume() : t.pause()); });

  function activate(el) {
    setLoops(el, true);
    el.classList.add('is-active');
    el.classList.remove('is-leaving');
  }
  function deactivate(el) {
    setLoops(el, false);
    // 전환이 중간에 끊겨도 숨는 화면의 글자·버튼이 '빠진 상태'로 남지 않게 되돌린다
    if (el.classList.contains('is-active') || el.classList.contains('is-leaving')) resetContent(el);
    el.classList.remove('is-active', 'is-leaving');
    gsap.set(el, { clearProps: 'transform,clipPath,opacity,filter,zIndex' });
  }
  function hideAllBut(keep) {
    $$('.scr').forEach((s) => { if (!keep.includes(s)) deactivate(s); });
  }

  const TRANSITIONS = {
    cut(out, inc) {
      hideAllBut([inc]);
      activate(inc);
      return enter(inc);
    },
    fade(out, inc) {
      activate(inc);
      out.classList.add('is-leaving');
      gsap.set(inc, { zIndex: 25 });
      return gsap.timeline()
        .add(leaveContent(out), 0)
        .fromTo(inc, { autoAlpha: 0 }, { autoAlpha: 1, duration: 0.5, ease: 'power1.inOut' }, 0.18)
        .add(enter(inc), 0.25)
        .add(() => resetContent(out));
    },
    morph(out, inc) {
      // 같은 네이비 히어로를 공유하는 온보딩: 히어로는 그대로, 글자·선택지만 교체
      const prevP = progressP(hooks(out, 'progress')[0] || out);
      return gsap.timeline()
        .add(leaveContent(out))
        .add(() => { activate(inc); deactivate(out); resetContent(out); }, 'swap')
        .add(enter(inc, { skipHero: true, prevP }));
    },
    sheet(out, inc) {
      activate(inc);
      const dim = $('.dim', inc);
      const sheet = $('.sheet', inc);
      return gsap.timeline()
        .fromTo(dim, { autoAlpha: 0 }, { autoAlpha: 1, duration: 0.4, ease: 'power1.out' }, 0)
        .fromTo(sheet, { yPercent: 100 }, { yPercent: 0, duration: 0.6, ease: 'power3.out' }, 0.05)
        .add(enter(inc), 0.2);
    },
    unsheet(out) {
      return gsap.timeline()
        .to($('.sheet', out), { yPercent: 100, duration: 0.4, ease: 'power2.in' }, 0)
        .to($('.dim', out), { autoAlpha: 0, duration: 0.35 }, 0.05);
    },
  };

  // 전환 종류별로 새 화면이 충분히 드러나 탭을 받아도 되는 시점(초)
  const READY_AT = { cut: 0, fade: 0.6, sheet: 0.45, unsheet: 0.4 };

  /* ---------- 이동 ---------- */
  function go(to, { evt, back = false, jump = false } = {}) {
    if (state.busy || to === state.cur || !scr(to)) return;
    const from = state.cur;
    const out = from && scr(from);
    const inc = scr(to);
    stopRunning();
    // 목록 이동·처음부터처럼 전환 도중 끼어들면, 앞 전환이 끝나며 새 화면을 숨기지 않도록 먼저 멈춘다
    if (state.tl && state.tl.isActive()) { state.tl.kill(); if (state.finish) state.finish(); }
    state.busy = true;
    if (from === 'splash') predecodeScreens(); // 스플래시를 탭해 건너뛰어도 다음 화면 이미지를 미리 푼다

    if (BEFORE[to]) BEFORE[to](inc, from);
    const kind = jump ? 'cut' : pickKind(from, to, back);
    if (to === 'terms' && jump) { hideAllBut([]); activate(scr('signup')); }
    const keep = to === 'terms' ? [inc, scr('signup')] : back && from === 'terms' ? [inc] : [inc];
    const tl = kind === 'cut' && to === 'terms' ? TRANSITIONS.sheet(null, inc) : TRANSITIONS[kind](out, inc, evt);
    state.tl = tl;
    state.finish = () => {
      hideAllBut(keep);
      keep.forEach((s) => gsap.set(s, { clearProps: 'zIndex,transform,filter,clipPath,opacity,visibility' }));
      state.finish = null;
    };
    // 탭을 다시 받는 시점: 새 화면이 다 드러난 순간 (morph는 화면이 바뀐 직후)
    const ready = kind === 'morph' ? tl.labels.swap + 0.15 : (READY_AT[kind] ?? 0);
    tl.call(() => { state.busy = false; }, null, Math.min(ready, tl.duration()));
    tl.eventCallback('onComplete', () => {
      if (state.finish) state.finish();
      state.busy = false;
      if (state.cur === to) afterEnter(to);
    });
    if (!back && !jump && from) state.stack.push(from);
    state.cur = to;
    markFlow(to);
  }

  function goBack() {
    if (state.busy) return;
    const prev = state.stack.pop();
    if (prev) go(prev, { back: true });
  }

  function jumpTo(key) {
    const idx = FLOW.findIndex(([k]) => k === key);
    state.stack = FLOW.slice(0, idx).map(([k]) => k).filter((k) => k !== 'terms' && k !== 'splash' && k !== 'loading');
    if (key === state.cur && key !== 'splash') return;
    if (key === 'splash') state.cur = null; // 스플래시는 다시 눌러도 로고 모션을 처음부터 재생
    state.busy = false;
    go(key, { jump: true });
  }

  /* ---------- 화면별 동작 ---------- */
  function stopRunning() {
    state.running.forEach((t) => t.kill());
    state.running = [];
  }

  const AFTER = {
    loading() {
      const el = scr('loading');
      const pct = $('[data-pct]', el);
      const bar = hooks(el, 'progress')[0];
      const rows = $$('[data-step]', el);
      const marks = rows.map((r) => $$('.done-mark', r));
      gsap.set(marks.flat(), { autoAlpha: 0, scale: 0.6 });
      const o = { v: 0 };
      const tl = gsap.timeline()
        .to(o, {
          v: 100, duration: LOADING_SECONDS, ease: 'power1.inOut',
          onUpdate: () => {
            if (pct) pct.textContent = Math.round(o.v);
            if (bar) bar.style.setProperty('--p', o.v / 100);
          },
        }, 0);
      marks.forEach((m, i) => {
        tl.to(m, { autoAlpha: 1, scale: 1, duration: 0.35, ease: 'back.out(2.4)' }, ((i + 1) / marks.length) * LOADING_SECONDS - 0.2);
      });
      tl.add(() => go('course', { evt: { clientX: undefined } }), `+=${0.6}`);
      state.running.push(tl);
    },
  };

  /* 가이드챗 메시지: 화면 전환이 끝나길 기다리지 않고 들어오는 흐름에 이어서 하나씩 부드럽게 떠오른다.
   * 튕기는 확대(back.out) 대신 위로 살짝 떠오르며 나타나고, 스크롤은 마지막에 한 번만 천천히 내린다.
   */
  function chatReveal(el) {
    const body = $('.chat-body', el);
    const msgs = $$('[data-msg]', el);
    gsap.set(msgs, { autoAlpha: 0, y: 16 });
    if (body) body.scrollTop = 0;
    const tl = gsap.timeline({ delay: 0.75 });
    let at = 0; // 각 메시지가 시작하는 시점: 내 말은 조금 빨리, 상대 말은 조금 뒤에 이어짐
    msgs.forEach((m, i) => {
      if (i > 0) at += m.dataset.from === 'me' ? CHAT_GAP * 0.55 : CHAT_GAP * 0.75;
      tl.to(m, { autoAlpha: 1, y: 0, duration: 0.6, ease: 'power3.out', clearProps: 'transform' }, at);
    });
    if (body) {
      const o = { y: 0 };
      tl.to(o, {
        y: () => body.scrollHeight - body.clientHeight, duration: 0.8, ease: 'power2.inOut',
        onUpdate: () => { body.scrollTop = o.y; },
      }, '-=0.5');
    }
    return tl;
  }

  /* ---------- 스플래시 로고 모션 ----------
   * 사용자가 준 로고 GIF(64프레임 · 80ms)를 배경을 뺀 프레임(assets/splash/logo-motion-v2)으로 캔버스에 1회 재생한다.
   * GSAP 타임라인으로 프레임을 넘기므로 처음부터·목록 이동 때 항상 0프레임(원 2개)부터 다시 시작하고,
   * 마지막 프레임(완성 로고)에서 멈춘 채 게이트로 넘어간다. file://로 열어도 동작한다.
   */
  const MOTION_FRAMES = 64;
  const MOTION_FRAME_MS = 31; // 원본 80ms(5.1초) → 31ms(약 2초)
  const MOTION_SECONDS = (MOTION_FRAMES * MOTION_FRAME_MS) / 1000;
  /* 프레임 재생기: 배경을 뺀 webp 프레임을 캔버스에 그린다.
   * 프레임을 미리 ImageBitmap(디코딩이 끝난 그림)으로 바꿔 둔다. 그냥 Image를 그리면 브라우저가
   * 디코딩 결과를 버렸다가 그릴 때 다시 풀어서 재생 중에 프레임이 끊긴다.
   */
  function framePlayer(dir, count) {
    const images = [];
    const bitmaps = [];
    let ready = null;
    let last = -1;
    const load = () => {
      if (ready) return ready;
      for (let i = 0; i < count; i += 1) {
        const img = new Image();
        img.src = `${dir}/f${String(i).padStart(2, '0')}.webp`;
        images.push(img);
      }
      ready = Promise.all(images.map((img, i) => (img.decode ? img.decode() : Promise.resolve())
        .then(() => (window.createImageBitmap ? createImageBitmap(img) : null))
        .then((bmp) => { if (bmp) bitmaps[i] = bmp; })
        .catch(() => {})));
      return ready;
    };
    const draw = (canvas, i) => {
      if (!ready) load();
      const k = Math.max(0, Math.min(count - 1, i));
      if (k === last && canvas.dataset.drawn) return; // 같은 프레임은 다시 그리지 않음
      const img = bitmaps[k] || images[k];
      if (!img || (!img.width && !img.naturalWidth)) return;
      last = k;
      canvas.dataset.drawn = '1';
      const w = img.naturalWidth || img.width;
      const h = img.naturalHeight || img.height;
      if (canvas.width !== w) { canvas.width = w; canvas.height = h; }
      const ctx = canvas.getContext('2d');
      ctx.clearRect(0, 0, w, h);
      ctx.drawImage(img, 0, 0);
    };
    return { load, draw, count };
  }

  const logoMotion = framePlayer('assets/splash/logo-motion-v2', MOTION_FRAMES);
  const motionReady = logoMotion.load();
  const drawMotionFrame = (canvas, i) => logoMotion.draw(canvas, i);
  // 로딩 화면 책(사용자 제공 GIF): 원본 80ms → 60ms로 조금 빠르게. 스플래시 재생과 겹치지 않게 그 뒤에 불러온다
  const bookMotion = framePlayer('assets/loading/book-motion', 64);
  const BOOK_SECONDS = (64 * 60) / 1000;
  // 회원가입 체크 아이콘(사용자 제공 GIF): 원본 80ms → 60ms로 조금 빠르게
  const checkMotion = framePlayer('assets/signup/check-motion', 64);
  const CHECK_SECONDS = (64 * 60) / 1000;
  let checkTl = null; // 약관 시트로 넘어가도 끝까지 재생되도록 state.running과 따로 관리

  // 프레임을 0번부터 마지막까지 한 번 재생하고 마지막 장면에서 멈춘다 (프레임을 다 불러온 뒤 시작)
  function playFrames(player, canvas, seconds) {
    delete canvas.dataset.drawn;
    player.draw(canvas, 0);
    const f = { i: 0 };
    const tl = gsap.timeline({ paused: true }).to(f, {
      i: player.count - 1, duration: seconds, ease: 'none',
      onUpdate: () => player.draw(canvas, Math.round(f.i)),
    });
    player.load().then(() => { if (!tl.isActive() && tl.progress() === 0 && tl.parent) { player.draw(canvas, 0); tl.play(); } });
    return tl;
  }

  // 화면 이미지 미리 디코딩: 처음 보이는 순간 큰 사진을 푸느라 프레임이 멈추지 않게 (한 번만)
  let predecoded = false;
  function predecodeScreens() {
    if (predecoded) return;
    predecoded = true;
    $$('.scr img').forEach((img) => { if (img.decode) img.decode().catch(() => {}); });
    bookMotion.load();
    checkMotion.load();
  }

  function splashIntro(el) {
    const canvas = $('.sp-motion', el);
    const word = $('.sp-word', el);
    gsap.killTweensOf([canvas, word]);
    gsap.set(canvas, { autoAlpha: 0, y: 0 });
    gsap.set(word, { autoAlpha: 0, y: 0 });
    drawMotionFrame(canvas, 0);

    const f = { i: 0 };
    const tl = gsap.timeline({ paused: true })
      .to(canvas, { autoAlpha: 1, duration: 0.3, ease: 'sine.out' }, 0)
      .to(f, {
        i: MOTION_FRAMES - 1, duration: MOTION_SECONDS, ease: 'none',
        onUpdate: () => drawMotionFrame(canvas, Math.round(f.i)),
      }, 0)
      .to(word, { autoAlpha: 1, duration: 0.6, ease: 'sine.inOut' }, MOTION_SECONDS - 0.6) // 텍스트 로고는 움직임 없이 투명도로만
      .add(() => gsap.to(canvas, { y: -6, duration: 2.4, ease: 'sine.inOut', yoyo: true, repeat: -1 }), MOTION_SECONDS + 0.1)
      .add(predecodeScreens, MOTION_SECONDS) // 로고가 완성돼 멈춰 있는 동안 다음 화면 이미지를 미리 푼다
      .add(() => go('gate'), MOTION_SECONDS + SPLASH_HOLD);
    // 프레임과 폰트를 모두 불러온 뒤 시작 (첫 실행에서 프레임이 비거나 글자가 바뀌며 튀지 않게)
    // 느린 네트워크에서 로고가 한없이 기다리지 않도록 폰트는 최대 0.8초만 기다린다
    const fontsReady = Promise.race([
      document.fonts ? document.fonts.ready : Promise.resolve(),
      new Promise((r) => setTimeout(r, 800)),
    ]);
    Promise.all([motionReady, fontsReady]).then(() => {
      if (!tl.isActive() && tl.progress() === 0 && state.running.includes(tl)) tl.play();
    });
    return tl;
  }

  // 전환이 시작되기 전에 맞춰 둘 초기 상태 (스플래시 인트로, 로딩 0%, 채팅 메시지 숨김)
  const BEFORE = {
    splash(el) {
      state.running.push(splashIntro(el));
    },
    loading(el) {
      const pct = $('[data-pct]', el);
      if (pct) pct.textContent = '0';
      hooks(el, 'progress').forEach((b) => { b.dataset.p = 0; b.style.setProperty('--p', 0); });
      gsap.set($$('.done-mark', el), { autoAlpha: 0, scale: 0.6 });
      // 책: 화면이 들어오는 순간 덮인 책(0프레임)부터 한 번 펼쳐지고 마지막 장면(펼친 책)에서 멈춘다
      const canvas = $('.ld-book-motion', el);
      if (canvas) state.running.push(playFrames(bookMotion, canvas, BOOK_SECONDS));
    },
    // 회원가입 체크: 원 아이콘이 돌다가 체크로 맺히고 멈춘다. 약관 시트를 닫고 돌아올 때는 다시 돌지 않고 체크 상태를 유지
    signup(el, from) {
      const canvas = $('.chk-motion', el);
      if (!canvas) return;
      if (checkTl) checkTl.kill();
      if (from === 'terms') { checkMotion.draw(canvas, checkMotion.count - 1); return; }
      checkTl = playFrames(checkMotion, canvas, CHECK_SECONDS);
    },
    chat(el) {
      state.running.push(chatReveal(el));
    },
  };

  function afterEnter(key) {
    if (AFTER[key]) AFTER[key]();
  }

  /* ---------- 선택 ---------- */
  function syncGroup(group) {
    const el = group.closest('.scr');
    const on = $$('[data-opt].on', group);
    $$('[data-count]', el).forEach((c) => { c.textContent = on.length; });
    $$('[data-cta]', el).forEach((cta) => {
      const was = cta.classList.contains('is-disabled');
      cta.classList.toggle('is-disabled', on.length === 0);
      if (was && on.length) gsap.fromTo(cta, { scale: 0.96 }, { scale: 1, duration: 0.5, ease: 'back.out(3)' });
    });
    if (group.dataset.select === 'single') {
      const idx = $$('[data-opt]', group).findIndex((o) => o.classList.contains('on'));
      if (idx >= 0) el.dataset.sel = idx; else delete el.dataset.sel;
    }
  }

  function pickOption(opt) {
    const group = opt.closest('[data-select]') || opt.parentElement;
    const multi = group.dataset.select === 'multi';
    const max = parseInt(group.dataset.max || '99', 10);
    if (!multi) {
      $$('[data-opt]', group).forEach((o) => o.classList.toggle('on', o === opt));
    } else if (opt.classList.contains('on')) {
      opt.classList.remove('on');
    } else if ($$('[data-opt].on', group).length >= max) {
      gsap.fromTo(opt, { x: -6 }, { x: 0, duration: 0.5, ease: 'elastic.out(1, 0.3)' });
      const badge = $('[data-count]', opt.closest('.scr'));
      if (badge) gsap.fromTo(badge.parentElement, { scale: 1.15 }, { scale: 1, duration: 0.4, ease: 'back.out(3)' });
      return;
    } else {
      opt.classList.add('on');
    }
    gsap.fromTo(opt, { scale: 0.97 }, { scale: 1, duration: 0.4, ease: 'back.out(3)' });
    syncGroup(group);
  }

  function syncTerms(el) {
    const terms = $$('[data-term]', el);
    const all = $('[data-all]', el);
    if (all) all.classList.toggle('on', terms.every((t) => t.classList.contains('on')));
    const ok = $$('[data-term][data-required]', el).every((t) => t.classList.contains('on'));
    $$('[data-cta]', el).forEach((c) => c.classList.toggle('is-disabled', !ok));
  }

  function toggleTerm(t, el) {
    if (t.hasAttribute('data-all')) {
      const next = !t.classList.contains('on');
      $$('[data-term]', el).forEach((x) => x.classList.toggle('on', next));
    } else {
      t.classList.toggle('on');
    }
    gsap.fromTo(t, { scale: 0.98 }, { scale: 1, duration: 0.35, ease: 'back.out(3)' });
    syncTerms(el);
  }

  function toggleMic(m) {
    const on = !m.classList.contains('rec');
    m.classList.toggle('rec', on);
    // 녹음 중: 링 두 개가 번갈아 퍼지며 사라진다 (그림자 애니메이션 대신 transform·opacity만 써서 끊김 없음)
    const rings = $$('.ct-mic-ring', m);
    gsap.killTweensOf(rings);
    gsap.fromTo(m, { scale: 0.94 }, { scale: 1, duration: 0.4, ease: 'back.out(3)' });
    if (on) {
      rings.forEach((r, i) => gsap.fromTo(r, { scale: 1, opacity: 0.9 },
        { scale: 1.55, opacity: 0, duration: 1.4, ease: 'sine.out', repeat: -1, delay: i * 0.7 }));
    } else {
      gsap.to(rings, { opacity: 0, duration: 0.2 });
    }
  }

  /* ---------- 톤 슬라이더 (Q4) ----------
   * [data-slider] 안의 [data-stop](data-left = 점 중심 x)과 손잡이 [data-knob].
   * 점을 누르거나 끌면 손잡이가 가장 가까운 단계에 붙고, 처음 고르는 순간 CTA가 켜진다.
   */
  const sliderStops = (slider) => $$('[data-stop]', slider);
  const stopLeft = (stop) => parseFloat(stop.dataset.left);

  function setStop(slider, idx, { snap = true } = {}) {
    const stops = sliderStops(slider);
    const knob = $('[data-knob]', slider);
    const el = slider.closest('.scr');
    stops.forEach((s, i) => s.classList.toggle('on', i === idx));
    if (snap) gsap.to(knob, { left: stopLeft(stops[idx]), duration: 0.45, ease: 'back.out(1.6)' });
    el.dataset.sel = idx;
    $$('[data-cta]', el).forEach((cta) => {
      if (!cta.classList.contains('is-disabled')) return;
      cta.classList.remove('is-disabled');
      gsap.fromTo(cta, { scale: 0.96 }, { scale: 1, duration: 0.5, ease: 'back.out(3)' });
    });
  }

  function nearestStop(slider, x) {
    const lefts = sliderStops(slider).map(stopLeft);
    return lefts.reduce((best, l, i) => (Math.abs(l - x) < Math.abs(lefts[best] - x) ? i : best), 0);
  }

  function sliderX(slider, clientX) {
    const r = slider.getBoundingClientRect();
    const z = r.width / slider.offsetWidth || 1; // 기기 프레임 zoom 보정
    return (clientX - r.left) / z;
  }

  let drag = null;
  device.addEventListener('pointerdown', (e) => {
    const slider = e.target.closest('[data-slider]');
    if (!slider) return;
    const lefts = sliderStops(slider).map(stopLeft);
    drag = { slider, min: Math.min(...lefts), max: Math.max(...lefts) };
    slider.setPointerCapture?.(e.pointerId);
  });
  device.addEventListener('pointermove', (e) => {
    if (!drag) return;
    const x = Math.max(drag.min, Math.min(drag.max, sliderX(drag.slider, e.clientX)));
    gsap.set($('[data-knob]', drag.slider), { left: x });
  });
  ['pointerup', 'pointercancel'].forEach((n) => device.addEventListener(n, (e) => {
    if (!drag) return;
    const { slider } = drag;
    drag = null;
    setStop(slider, nearestStop(slider, sliderX(slider, e.clientX)));
  }));

  function resetSliders() {
    $$('[data-slider]').forEach((slider) => {
      const knob = $('[data-knob]', slider);
      if (knob.dataset.home === undefined) knob.dataset.home = knob.style.left || getComputedStyle(knob).left;
      gsap.set(knob, { left: knob.dataset.home });
      sliderStops(slider).forEach((s) => s.classList.remove('on'));
      const el = slider.closest('.scr');
      delete el.dataset.sel;
      $$('[data-cta]', el).forEach((c) => c.classList.add('is-disabled'));
    });
  }

  /* ---------- 이벤트 ---------- */
  device.addEventListener('click', (e) => {
    const el = e.target.closest('.scr');
    if (!el) return;
    const t = (s) => e.target.closest(s);
    // 선택·체크는 등장 모션 중에도 바로 반응하고, 화면 이동만 전환 중에 막는다
    if (t('[data-slider]')) return; // 슬라이더는 pointerup에서 처리
    const opt = t('[data-opt]');
    if (opt) return pickOption(opt);
    const term = t('[data-term], [data-all]');
    if (term) return toggleTerm(term, el);
    const mic = t('[data-mic]');
    if (mic) return toggleMic(mic);
    if (state.busy) return;
    if (t('[data-back], [data-close]')) return goBack();
    const nav = t('[data-go]');
    if (nav && !nav.classList.contains('is-disabled')) return go(nav.dataset.go, { evt: e });
    if (el.dataset.screen === 'splash') go('gate');
  });

  device.addEventListener('pointerdown', (e) => {
    const b = e.target.closest('[data-go], [data-cta], [data-back]');
    if (b && !b.classList.contains('is-disabled')) gsap.to(b, { scale: 0.97, duration: 0.12, ease: 'power2.out' });
  });
  ['pointerup', 'pointerleave', 'pointercancel'].forEach((n) => device.addEventListener(n, (e) => {
    const b = e.target.closest('[data-go], [data-cta], [data-back]');
    if (b) gsap.to(b, { scale: 1, duration: 0.3, ease: 'back.out(3)' });
  }, true));

  document.addEventListener('keydown', (e) => {
    if (e.key === 'ArrowLeft' || e.key === 'Escape') goBack();
  });

  /* ---------- 흐름 패널 ---------- */
  const list = $('#flowList');
  FLOW.forEach(([key, no, label]) => {
    const li = document.createElement('li');
    li.className = 'flow__item';
    li.dataset.key = key;
    const btn = document.createElement('button');
    btn.type = 'button';
    const n = document.createElement('span');
    n.className = 'no';
    n.textContent = no;
    const l = document.createElement('span');
    l.textContent = label;
    btn.append(n, l);
    btn.addEventListener('click', () => jumpTo(key));
    li.append(btn);
    list.append(li);
  });
  function markFlow(key) {
    $$('.flow__item').forEach((li) => li.classList.toggle('is-current', li.dataset.key === key));
  }

  $('#restart').addEventListener('click', () => {
    $$('[data-opt].on, [data-term].on, [data-all].on').forEach((o) => {
      if (!o.hasAttribute('data-default-on')) o.classList.remove('on');
    });
    $$('[data-select]').forEach(syncGroup);
    $$('.scr').forEach((s) => $$('[data-term]', s).length && syncTerms(s));
    resetSliders();
    state.stack = [];
    state.busy = false;
    // 이미 스플래시에 있어도 로고 모션을 처음(원 2개)부터 다시 재생한다
    if (state.cur === 'splash') state.cur = null;
    jumpTo('splash');
  });
  $('#back').addEventListener('click', goBack);

  /* ---------- 크기 맞춤 ---------- */
  const phone = $('#phone');
  function fit() {
    const s = Math.min(1, (innerHeight - 48) / 804, (innerWidth - 32) / 384);
    phone.style.zoom = s;
  }
  addEventListener('resize', fit);
  fit();

  /* ---------- 시작 ---------- */
  $$('[data-opt].on').forEach((o) => o.setAttribute('data-default-on', ''));
  $$('[data-knob]').forEach((k) => { k.dataset.home = getComputedStyle(k).left; }); // 처음부터 때 되돌릴 손잡이 위치
  $$('[data-a="float"]').forEach((f, i) => {
    addLoop(gsap.to(f, { y: -8, duration: 2.4 + (i % 3) * 0.3, ease: 'sine.inOut', yoyo: true, repeat: -1 }));
  });
  // 무한 반복 루프: sway = 살짝 기울었다 돌아옴, drift = 좌우로 천천히 흐름
  $$('[data-loop="sway"]').forEach((el) => {
    addLoop(gsap.fromTo(el, { rotation: -2 }, { rotation: 2, duration: 3.6, ease: 'sine.inOut', yoyo: true, repeat: -1 }));
  });
  $$('[data-loop="drift"]').forEach((el, i) => {
    const dir = i % 2 ? -1 : 1;
    addLoop(gsap.fromTo(el, { x: -10 * dir }, { x: 14 * dir, duration: 4 + i * 0.8, ease: 'sine.inOut', yoyo: true, repeat: -1 }));
    const base = parseFloat(getComputedStyle(el).opacity) || 1;
    addLoop(gsap.fromTo(el, { opacity: base * 0.6 }, { opacity: Math.min(1, base * 1.3), duration: 2.6 + i * 0.5, ease: 'sine.inOut', yoyo: true, repeat: -1 }));
  });
  // twinkle = 별이 은은하게 반짝임: 천천히 숨 쉬듯 커졌다 작아지며 살짝 돌고 떠다니고,
  // 그 사이 짧게 밝아졌다(반짝) 돌아온다. 각 주기를 서로 다르게 해서 같은 박자로 반복되지 않게 한다.
  $$('[data-loop="twinkle"]').forEach((el) => {
    gsap.set(el, { transformOrigin: '50% 50%' });
    addLoop(gsap.fromTo(el, { scale: 0.86 }, { scale: 1.06, duration: 1.7, ease: 'sine.inOut', yoyo: true, repeat: -1 }));
    addLoop(gsap.fromTo(el, { rotation: -7 }, { rotation: 7, duration: 3.1, ease: 'sine.inOut', yoyo: true, repeat: -1 }));
    addLoop(gsap.fromTo(el, { y: 2 }, { y: -5, duration: 2.5, ease: 'sine.inOut', yoyo: true, repeat: -1 }));
    addLoop(gsap.timeline({ repeat: -1, repeatDelay: 1.1 })
      .to(el, { opacity: 0.7, duration: 0.9, ease: 'sine.inOut' })
      .to(el, { opacity: 1, filter: 'brightness(1.45) drop-shadow(0 0 8px rgba(62,230,193,0.65))', duration: 0.35, ease: 'power2.out' })
      .to(el, { filter: 'brightness(1) drop-shadow(0 0 0px rgba(62,230,193,0))', duration: 0.8, ease: 'sine.inOut' }), el);
  });
  const start = new URLSearchParams(location.search).get('s');
  if (start && start !== 'splash') predecodeScreens(); // 스플래시를 건너뛰면 바로 미리 푼다
  go(start && scr(start) ? start : 'splash');
})();
