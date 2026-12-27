// Albion Fan Hub r89 penalty game — pre-whistle goal-line shuffling, whistle-locked dives
(() => {
  "use strict";

  // Storage-safe facade: keeps the site functional when mobile privacy settings block localStorage.
  const localStorage = (() => {
    const memory = Object.create(null);
    let native = null;
    try {
      native = window.localStorage;
      const probe = "__albion_storage_probe__";
      native.setItem(probe, "1");
      native.removeItem(probe);
    } catch { native = null; }
    const keys = () => {
      const set = new Set(Object.keys(memory));
      if (native) {
        try { for (let i = 0; i < native.length; i += 1) { const key = native.key(i); if (key) set.add(key); } } catch {}
      }
      return [...set];
    };
    const api = {
      getItem(key) {
        const name = String(key);
        if (native) { try { const value = native.getItem(name); if (value !== null) return value; } catch {} }
        return Object.prototype.hasOwnProperty.call(memory, name) ? memory[name] : null;
      },
      setItem(key, value) {
        const name = String(key); const text = String(value); memory[name] = text;
        if (native) { try { native.setItem(name, text); } catch {} }
      },
      removeItem(key) {
        const name = String(key); delete memory[name];
        if (native) { try { native.removeItem(name); } catch {} }
      },
      clear() {
        Object.keys(memory).forEach((key) => delete memory[key]);
        if (native) { try { native.clear(); } catch {} }
      },
      key(index) { return keys()[Number(index)] ?? null; },
      get length() { return keys().length; },
    };
    return new Proxy(api, {
      ownKeys() { return keys(); },
      getOwnPropertyDescriptor(_target, prop) {
        if (typeof prop === "string" && keys().includes(prop)) return { enumerable: true, configurable: true, value: api.getItem(prop), writable: false };
        return Object.getOwnPropertyDescriptor(api, prop);
      },
    });
  })();

  const $ = (id) => document.getElementById(id);
  const stage = $("penaltyStage");
  if (!stage) return;

  const goalMouth = $("goalMouth");
  const ball = $("penaltyBall");
  const ballShadow = $("penaltyBallShadow");
  const keeper = $("keeperFigure");
  const taker = $("takerFigure");
  const referee = $("refereeFigure");
  const reticle = $("aimReticle");
  const pitchPointer = $("pitchPointer");
  const lowShotControls = $("mobileLowShotControls");
  const cue = $("reactionCue");
  const decision = $("kickDecision");
  const status = $("shootoutStatus");
  const readyPanel = $("palaceReadyPanel");
  const readyButton = $("palaceReadyButton");
  const panenka = $("panenkaChoice");
  const tutorial = $("shootoutTutorial");
  const tutorialDismiss = $("dismissShootoutTutorial");
  const shootoutMenu = $("shootoutMenu");
  const soundButton = $("shootoutSound");
  const summary = $("shootoutSummary");
  const shareButton = $("shareShootout");
  const shootoutCard = $("shootout");
  const miniScore = $("stadiumMiniScore");
  const celebrationPlayers = $("celebrationPlayers");
  const confetti = $("shootoutConfetti");
  const swipeTrail = $("swipeTrail");
  const saveImpact = $("saveImpact");
  const turfKick = $("turfKick");
  const keeperBottle = $("keeperBottle");
  const aimRiskLabel = $("aimRiskLabel");
  const keeperChoiceMarker = $("keeperChoiceMarker");

  const preWhistleControls = document.createElement("div");
  preWhistleControls.className = "pre-whistle-controls";
  preWhistleControls.hidden = true;
  preWhistleControls.setAttribute("aria-label", "Pre-whistle goalkeeper movement");
  preWhistleControls.style.pointerEvents = "none";
  preWhistleControls.innerHTML = `<span>SHUFFLE ALONG THE LINE · NO DIVE UNTIL THE WHISTLE</span>`;
  stage.appendChild(preWhistleControls);

  // The save prompt belongs inside the playing scene.
  if (readyPanel && readyPanel.parentElement !== stage) stage.appendChild(readyPanel);

  const goalBox = { left: 0.26, top: 0.12, width: 0.48, height: 0.365 };
  const PITCH_GOAL_LINE_RATIO = 315 / 650;
  const ballStart = { x: 0.5, y: 485 / 650 };
  // r66: Brighton can deliberately aim narrowly wide or high. The visible target is
  // limited to five per cent beyond the frame so misses remain intentional and fair.
  const AIM_MARGIN = 0.05;
  const FRAME_CONTACT_MARGIN = 0.014;
  const AIM_DRAG_MOUSE_PX = 4;
  const AIM_DRAG_TOUCH_RATIO = 0.018;
  const MOBILE_PENALTY_QUERY = "(max-width: 760px), (max-height: 520px) and (orientation: landscape) and (pointer: coarse)";
  const mobilePenaltyLayout = () => window.matchMedia(MOBILE_PENALTY_QUERY).matches;
  const takerBootRatio = 0.948;
  // The centre of the rendered 18-yard line is y=570 in a 650-high pitch SVG.
  // Starting boots are normally 1.2–4.5% of the stage beyond that line.
  const PENALTY_AREA_LINE_Y = 570 / 650;

  function mobileRunUpBootY(profile = state.pendingRunProfile || "angle", style = state.pendingRunStyle || "direct") {
    const byProfile = { angle: .922, straight: .907, reverse: .917, stutter: .889 };
    let bootY = byProfile[profile] ?? .915;
    if (style === "quick") bootY -= .012;
    if (style === "measured") bootY += .004;
    return clamp(bootY, PENALTY_AREA_LINE_Y + .007, .932);
  }

  // Real-world proportions: keeper (about 1.9m) occupies roughly 78% of
  // the 2.44m goal height. The taker is bigger because he is closer to camera.
  // Use the measured stage height, not a percentage of its width: this stays
  // consistent in portrait and landscape without stretching either SVG.
  let lastTakerScenicWidth = 0;
  function sizeTakerForPitch() {
    if (!stage.clientHeight) return;
    syncGoalBox();
    const goalHeight = goalBox.height * stage.clientHeight;
    const apparentSize = mobilePenaltyLayout() ? 1.34 : 1.43;
    const takerWidth = clamp(goalHeight * .78 * apparentSize * 170 / 261, 42, 150);
    if (Math.abs(takerWidth - lastTakerScenicWidth) > .4) {
      taker.style.setProperty("--taker-scenic-width", `${takerWidth.toFixed(2)}px`);
      lastTakerScenicWidth = takerWidth;
    }
  }

  function mobileReadyTopPx(profile = state.pendingRunProfile, style = state.pendingRunStyle) {
    const stageHeight = Math.max(1, stage.clientHeight);
    // SVG intrinsic height is fixed by viewBox 170×290. Do not use an
    // animated bounding rectangle, which includes running/leaning transforms.
    const widthPx = Number.parseFloat(window.getComputedStyle(taker).width);
    const renderedHeight = Number.isFinite(widthPx) && widthPx > 0
      ? widthPx * (290 / 170)
      : stageHeight * .18;
    const desiredBootY = mobileRunUpBootY(profile, style);
    return clamp(stageHeight * desiredBootY - renderedHeight * takerBootRatio, stageHeight * .48, stageHeight * .82);
  }

  function mobileReadyLeftPercent(profile = state.pendingRunProfile || "angle") {
    const leftFooted = taker.dataset.foot === "left";
    const positions = {
      angle: leftFooted ? 55.5 : 44.5,
      straight: leftFooted ? 53.2 : 46.8,
      reverse: leftFooted ? 44.8 : 55.2,
      stutter: leftFooted ? 53 : 47,
    };
    return positions[profile] ?? (leftFooted ? 54 : 46);
  }

  function setTakerReadyPosition(profile = state.pendingRunProfile, style = state.pendingRunStyle) {
    sizeTakerForPitch();
    const mobile = mobilePenaltyLayout();
    const readyLeft = mobileReadyLeftPercent(profile);
    const readyTop = mobileReadyTopPx(profile, style);
    taker.style.left = mobile ? `${readyLeft}%` : "50%";
    taker.style.top = mobile ? `${readyTop}px` : "49%";
    taker.style.transform = "translate(-50%,0)";
    stage.dataset.takerReady = mobile ? "outside-box" : "desktop";
    if (mobile) {
      stage.style.setProperty("--run-start-boot-y", `${mobileRunUpBootY(profile, style) * 100}%`);
      stage.style.setProperty("--run-start-left", `${readyLeft}%`);
    } else {
      stage.style.removeProperty("--run-start-boot-y");
      stage.style.removeProperty("--run-start-left");
    }
  }

  // Avoid rewriting layout-dependent CSS variables for every pointer movement.
  // Re-evaluate when the measured goal/stage geometry actually changes.
  let lastGoalGeometry = null;
  let lastCalibratedStage = "";
  function syncGoalBox() {
    const stageRect = stage.getBoundingClientRect();
    // r106: the mobile frame must retain a 3:1 width-to-height aspect.
    // The old CSS used percentages of two unrelated dimensions; on wide
    // phones and tablets this stretched the goal to more than five times its height.
    if (stageRect.width > 0 && stageRect.height > 0 && mobilePenaltyLayout()) {
      const settings = window.getComputedStyle(shootoutCard);
      const widthPct = Number.parseFloat(settings.getPropertyValue("--r82-goal-width"));
      const heightPct = Number.parseFloat(settings.getPropertyValue("--r82-goal-height"));
      if (Number.isFinite(widthPct) && Number.isFinite(heightPct) && widthPct > 0 && heightPct > 0) {
        const key = [stageRect.width, stageRect.height, widthPct, heightPct].map(n => n.toFixed(2)).join(":");
        if (key !== lastCalibratedStage) {
          const width = Math.min(stageRect.width * widthPct / 100, stageRect.height * heightPct * 3.02 / 100);
          goalMouth.style.setProperty("--scene-goal-width", `${width.toFixed(2)}px`);
          goalMouth.style.setProperty("--scene-goal-left", `${((stageRect.width - width) / 2).toFixed(2)}px`);
          lastCalibratedStage = key;
        }
      }
    } else if (lastCalibratedStage) {
      goalMouth.style.removeProperty("--scene-goal-width");
      goalMouth.style.removeProperty("--scene-goal-left");
      lastCalibratedStage = "";
    }
    const goalRect = goalMouth.getBoundingClientRect();
    if (!stageRect.width || !stageRect.height || !goalRect.width || !goalRect.height) return goalBox;
    const geometry = [
      (goalRect.left - stageRect.left) / stageRect.width,
      (goalRect.top - stageRect.top) / stageRect.height,
      goalRect.width / stageRect.width,
      goalRect.height / stageRect.height
    ];
    if (lastGoalGeometry && geometry.every((value, index) =>
      Math.abs(value - lastGoalGeometry[index]) < .00005)) return goalBox;
    lastGoalGeometry = geometry;
    [goalBox.left, goalBox.top, goalBox.width, goalBox.height] = geometry;
    stage.style.setProperty("--goal-left", `${goalBox.left * 100}%`);
    stage.style.setProperty("--goal-top", `${goalBox.top * 100}%`);
    stage.style.setProperty("--goal-width", `${goalBox.width * 100}%`);
    stage.style.setProperty("--goal-height", `${goalBox.height * 100}%`);
    stage.style.setProperty("--aim-left", `${(goalBox.left - goalBox.width * AIM_MARGIN) * 100}%`);
    stage.style.setProperty("--aim-top", `${(goalBox.top - goalBox.height * AIM_MARGIN) * 100}%`);
    stage.style.setProperty("--aim-width", `${goalBox.width * (1 + AIM_MARGIN * 2) * 100}%`);
    stage.style.setProperty("--aim-height", `${goalBox.height * (1 + AIM_MARGIN) * 100}%`);
    return goalBox;
  }
  // SVG boots finish at y=229 in the keeper's 250-unit viewBox.
  // Keep the painted line visible in front of both boots on small screens.
  const keeperBootRatio = 229 / 250;
  const clamp = (value, min, max) => Math.max(min, Math.min(max, value));
  const sleep = (ms) => new Promise((resolve) => window.setTimeout(resolve, ms));
  const reducedMotion = () =>
    document.body.classList.contains("user-reduce-motion") ||
    window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;

  // Keep the opening pair cinematic, then tighten repeated routines so a full shoot-out moves briskly.
  const ceremonyPace = () => {
    const kicks = (state?.albionKicks || 0) + (state?.palaceKicks || 0);
    return kicks < 2 ? 0.92 : kicks < 6 ? 0.64 : 0.56;
  };

  function haptic(pattern) {
    if (reducedMotion() || !navigator.vibrate) return;
    try { navigator.vibrate(pattern); } catch {}
  }

  const GAME = Object.freeze({
    shotSpread: 0.0022,
    keeperNoise: 0.39,
    keeperReach: 0.109,
    palaceMiss: 0.12,
    saveRadius: 0.265,
    fingertipMargin: 0.085,
    preContactWindow: 380,
    postContactWindow: 650,
    flight: 790,
    runUpScale: 1.04,
    cueStrength: 0.68,
    diveAssist: 0.08,
    sameSideBonus: 0.035,
    scoringDifficultyIncrease: 0.035,
    contactDecisionDelay: 660,
    edgeAccuracyPenalty: 0.0055,
  });

  const albionTakers = window.ALBION_DATA_R66?.penaltyTakers || [];
  const palaceTakers = window.ALBION_DATA_R66?.palaceTakers || [];
  const shuffledIndexes = (length) => shuffled(Array.from({ length }, (_, index) => index));
  const takerAt = (side, kickIndex) => {
    const pool = side === "albion" ? albionTakers : palaceTakers;
    const order = side === "albion" ? state.albionOrder : state.palaceOrder;
    if (!pool.length) return { name: side === "albion" ? "Albion taker" : "Palace taker", number: "", foot: "right", style: "direct", pose: "relaxed", accuracy: .75, power: .78, disguise: .65 };
    const cycle = Math.floor(kickIndex / pool.length);
    if (cycle > 0 && kickIndex % pool.length === 0) {
      if (side === "albion") state.albionOrder = shuffledIndexes(pool.length);
      else state.palaceOrder = shuffledIndexes(pool.length);
    }
    const activeOrder = side === "albion" ? state.albionOrder : state.palaceOrder;
    return pool[activeOrder[kickIndex % pool.length] ?? (kickIndex % pool.length)];
  };

  function clearTakerPose() {
    if (!taker) return;
    delete taker.dataset.pose;
  }

  function showTurfKick(foot = "right", strength = 1) {
    if (!turfKick || reducedMotion()) return;
    turfKick.hidden = false;
    turfKick.className = `turf-kick ${foot === "left" ? "turf-left" : "turf-right"} ${strength > 1 ? "turf-strong" : ""}`;
    turfKick.getAnimations().forEach((animation) => animation.cancel());
    turfKick.animate([
      { opacity: 0, transform: "translate(-50%,-50%) scale(.55)" },
      { opacity: .88, transform: `translate(calc(-50% + ${foot === "left" ? -4 : 4}px),-58%) scale(${.9 + strength * .08})`, offset: .26 },
      { opacity: 0, transform: `translate(calc(-50% + ${foot === "left" ? -13 : 13}px),-115%) scale(1.22)` },
    ], { duration: 520, easing: "cubic-bezier(.16,.64,.2,1)" });
    window.setTimeout(() => { turfKick.hidden = true; }, 540);
  }

  const state = {
    phase: "loading",
    locked: true,
    finished: false,
    gameRun: 0,
    aim: { x: 0.5, y: 0.5 },
    albionResults: [],
    palaceResults: [],
    albionGoals: 0,
    palaceGoals: 0,
    albionKicks: 0,
    palaceKicks: 0,
    palaceSaves: 0,
    userSaves: 0,
    reactionTimes: [],
    catches: 0,
    fingertips: 0,
    albionShots: [],
    palaceShots: [],
    panenkaAttempts: 0,
    panenkaGoals: 0,
    contactAt: 0,
    reactionOpen: false,
    currentReactionWindow: GAME.postContactWindow,
    currentShotPower: .84,
    currentShotFlight: GAME.flight,
    currentShotCornerLoad: 0,
    palaceTarget: null,
    palaceMiss: false,
    userDive: null,
    reactionTimer: 0,
    sequence: 0,
    sound: localStorage.getItem("albionSound") === "on",
    audioUnlocked: false,
    pointerStart: null,
    pointerLast: null,
    activePointerId: null,
    pendingDive: null,
    aimPointerActive: false,
    takerPose: "relaxed",
    aimDragMoved: false,
    centreHoldTimer: 0,
    centreHoldPoint: null,
    collisionFrame: 0,
    saveResolutionLocked: false,
    shotStyle: "normal",
    aimGesture: { distance: 0, duration: 0, speed: 0.42 },
    ceremonySkip: false,
    pendingRunProfile: "angle",
    pendingRunStyle: "direct",
    albionOrder: [],
    palaceOrder: [],
  };

  state.albionOrder = shuffledIndexes(albionTakers.length);
  state.palaceOrder = shuffledIndexes(palaceTakers.length);

  let audioContext = null;
  let currentAnimations = [];
  let keeperRoutineIndex = 0;
  let runUpProfileBag = [];
  let lastRunUpProfile = "";
  let chantIndex = -1;
  let chantStopTimer = 0;
  let chantFadeTimer = 0;
  let chantHardStopTimer = 0;
  const chantTracks = [
    "seagulls.mp3",
    "albion-albion-albion.mp3",
    "we-are-brighton.mp3",
    "come-on-brighton.mp3",
    "b-r-i-g-h-t-o-n.mp3",
  ];
  const chantAudio = new Audio();
  chantAudio.preload = "none";
  chantAudio.volume = 0.24;

  function isMobilePenalty() { return window.matchMedia?.(MOBILE_PENALTY_QUERY).matches; }
  function config() {
    if (!isMobilePenalty()) return GAME;
    return {
      ...GAME,
      saveRadius: GAME.saveRadius + .018,
      fingertipMargin: GAME.fingertipMargin + .012,
      diveAssist: GAME.diveAssist + .035,
      sameSideBonus: GAME.sameSideBonus + .01,
      postContactWindow: GAME.postContactWindow + 45,
      contactDecisionDelay: GAME.contactDecisionDelay + 45,
      preContactWindow: GAME.preContactWindow + 35,
    };
  }

  function ensureAudio() {
    if (!state.sound || !state.audioUnlocked) return null;
    try {
      audioContext ||= new (window.AudioContext || window.webkitAudioContext)();
      if (audioContext.state === "suspended") audioContext.resume().catch(() => {});
      return audioContext;
    } catch {
      return null;
    }
  }

  function unlockAudio() {
    if (!state.sound || state.audioUnlocked) return;
    if (navigator.userActivation && !navigator.userActivation.isActive) return;
    state.audioUnlocked = true;
    try {
      audioContext ||= new (window.AudioContext || window.webkitAudioContext)();
      if (audioContext.state === "suspended") audioContext.resume().catch(() => {});
      const osc = audioContext.createOscillator();
      const gain = audioContext.createGain();
      gain.gain.value = 0.00001;
      osc.connect(gain).connect(audioContext.destination);
      osc.start(); osc.stop(audioContext.currentTime + 0.015);
      try { chantAudio.load(); } catch {}
    } catch {
      state.audioUnlocked = false;
    }
  }

  function stopChant() {
    window.clearTimeout(chantStopTimer);
    window.clearTimeout(chantHardStopTimer);
    window.clearInterval(chantFadeTimer);
    chantStopTimer = 0;
    chantHardStopTimer = 0;
    chantFadeTimer = 0;
    chantAudio.pause();
    try { chantAudio.currentTime = 0; } catch {}
  }

  function stopOtherSiteAudio() {
    try { window.AlbionStopAllAudio?.(); } catch {}
    document.querySelectorAll("audio").forEach((audio) => {
      try { audio.pause(); audio.currentTime = 0; } catch {}
    });
  }

  function playAlbionChant(victory = false) {
    if (!state.sound || !state.audioUnlocked) return;
    stopChant();
    if (victory) {
      stopOtherSiteAudio();
      chantAudio.src = "sussex-by-the-sea.mp3";
    } else {
      let next = Math.floor(Math.random() * chantTracks.length);
      if (chantTracks.length > 1 && next === chantIndex) next = (next + 1) % chantTracks.length;
      chantIndex = next;
      chantAudio.src = chantTracks[next];
    }
    chantAudio.volume = victory ? 0.28 : 0.23;
    try { chantAudio.currentTime = 0; } catch {}
    chantAudio.load();
    chantAudio.play()?.catch(() => {});
    const fadeAt = victory ? 9000 : 2600;
    const stopAt = victory ? 10000 : 3400;
    chantStopTimer = window.setTimeout(() => {
      chantFadeTimer = window.setInterval(() => {
        chantAudio.volume = Math.max(0, chantAudio.volume - (victory ? 0.028 : 0.04));
      }, 90);
    }, fadeAt);
    chantHardStopTimer = window.setTimeout(() => {
      stopChant();
      chantAudio.volume = victory ? 0.28 : 0.23;
    }, stopAt);
  }

  function tone(frequency, duration = 0.08, type = "sine", gain = 0.04, endFrequency = null) {
    const context = ensureAudio();
    if (!context) return;
    const oscillator = context.createOscillator();
    const volume = context.createGain();
    oscillator.type = type;
    oscillator.frequency.setValueAtTime(frequency, context.currentTime);
    if (endFrequency) oscillator.frequency.exponentialRampToValueAtTime(endFrequency, context.currentTime + duration);
    volume.gain.setValueAtTime(Math.max(.0001, gain), context.currentTime);
    volume.gain.exponentialRampToValueAtTime(0.0001, context.currentTime + duration);
    oscillator.connect(volume).connect(context.destination);
    oscillator.start();
    oscillator.stop(context.currentTime + duration);
  }

  function noiseBurst(duration = .12, gain = .035, lowpass = 1600) {
    const context = ensureAudio();
    if (!context) return;
    const length = Math.max(1, Math.floor(context.sampleRate * duration));
    const buffer = context.createBuffer(1, length, context.sampleRate);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < length; i += 1) {
      const envelope = Math.pow(1 - i / length, 1.7);
      data[i] = (Math.random() * 2 - 1) * envelope;
    }
    const source = context.createBufferSource();
    const filter = context.createBiquadFilter();
    const volume = context.createGain();
    source.buffer = buffer;
    filter.type = "lowpass";
    filter.frequency.value = lowpass;
    volume.gain.value = gain;
    source.connect(filter).connect(volume).connect(context.destination);
    source.start();
  }

  function crowdLayer(intensity = 1, duration = .55, pitch = 185) {
    noiseBurst(duration, .022 * intensity, 1050);
    [0, 45, 92, 145].forEach((delay, index) => window.setTimeout(() => {
      tone(pitch + index * 28, duration * (.78 + index * .04), "sine", .0085 * intensity, pitch + 55 + index * 18);
    }, delay));
  }

  function sound(kind) {
    if (!state.sound) return;
    const vary = (base, amount = .08) => base * (1 + (Math.random() * 2 - 1) * amount);
    if (kind === "whistle") {
      // Referee-style peal: bright harmonics, fast attack and a breathy tail.
      tone(vary(2850, .025), .135, "square", .018, vary(2380, .02));
      tone(vary(3650, .02), .11, "sine", .010, vary(3180, .02));
      noiseBurst(.095, .0085, 5200);
      window.setTimeout(() => tone(vary(2710, .02), .075, "square", .010, vary(2310, .02)), 78);
    } else if (kind === "finalWhistle") {
      [0, 165, 350].forEach((delay, index) => window.setTimeout(() => tone(vary(index === 1 ? 1775 : 1530, .025), .13, "sine", .028, vary(1840, .02)), delay));
    } else if (kind === "kick") {
      noiseBurst(.048, vary(.068, .13), vary(720, .15));
      tone(vary(88, .16), .09, "triangle", vary(.064, .12), vary(54, .12));
      window.setTimeout(() => noiseBurst(.026, .019, vary(2300, .16)), 12);
    } else if (kind === "net") {
      noiseBurst(.22, vary(.034, .16), vary(2600, .18));
      window.setTimeout(() => noiseBurst(.16, .016, vary(3800, .18)), 52);
      window.setTimeout(() => noiseBurst(.1, .009, vary(1800, .2)), 115);
    } else if (kind === "goal") {
      sound("net");
    } else if (kind === "save") {
      noiseBurst(.085, vary(.048, .16), vary(980, .16));
      tone(vary(122, .11), .13, "triangle", vary(.041, .12), vary(78, .12));
      window.setTimeout(() => noiseBurst(.05, .013, 1900), 35);
    } else if (kind === "catch") {
      noiseBurst(.07, vary(.04, .12), vary(820, .14));
      tone(vary(102, .1), .095, "triangle", .033, vary(68, .1));
      window.setTimeout(() => noiseBurst(.04, .012, 1300), 28);
    } else if (kind === "post") {
      tone(vary(1180, .06), .24, "triangle", .038, vary(735, .06));
      noiseBurst(.04, .014, 4400);
    } else if (kind === "gloves") {
      noiseBurst(.045, .017, vary(1300, .12));
      tone(vary(215, .08), .045, "triangle", .012, vary(155, .08));
    } else if (kind === "footsteps") {
      noiseBurst(.025, .008, vary(550, .15));
    } else if (kind === "albionCheer") {
      crowdLayer(1.32, .78, vary(184, .05));
      window.setTimeout(() => crowdLayer(.92, .56, vary(232, .05)), 180);
      window.setTimeout(() => crowdLayer(.62, .44, vary(270, .05)), 390);
    } else if (kind === "palaceCheer") {
      crowdLayer(.82, .62, vary(154, .05));
      window.setTimeout(() => crowdLayer(.5, .4, vary(188, .05)), 190);
    } else if (kind === "win") {
      crowdLayer(1.72, 1.1, 180);
      window.setTimeout(() => crowdLayer(1.32, .94, 245), 210);
      window.setTimeout(() => crowdLayer(.92, .72, 285), 520);
      window.setTimeout(() => tone(440, .4, "sine", .017, 660), 120);
    } else if (kind === "gasp") {
      noiseBurst(.23, .021, 780);
      tone(128, .21, "sine", .011, 96);
    } else {
      noiseBurst(.08, .018, 1200);
    }
  }

  function readRecord() {
    try {
      return {
        played: 0,
        wins: 0,
        saves: 0,
        bestSaveRate: 0,
        ...JSON.parse(localStorage.getItem("albionShootoutRecord") || "{}"),
      };
    } catch {
      return { played: 0, wins: 0, saves: 0, bestSaveRate: 0 };
    }
  }

  function renderRecord() {
    const record = readRecord();
    $("shootoutRecords").textContent =
      `Your derby record: ${record.wins} wins from ${record.played} · ${record.saves} Palace penalties saved · best save rate ${record.bestSaveRate}%`;
  }


  const TAKER_POSES = ["relaxed", "hands-hips", "focus", "shoulder-roll", "hands-low"];
  const PLAYER_POSE_MAP = { relaxed: "relaxed", sleeve: "shoulder-roll", hips: "hands-hips", shoulder: "shoulder-roll", behind: "hands-low" };

  function chooseTakerPose(player, turnIndex = 0) {
    if (player?.pose && PLAYER_POSE_MAP[player.pose]) return PLAYER_POSE_MAP[player.pose];
    const seed = (player?.name || "Albion").split("").reduce((total, char) => total + char.charCodeAt(0), 0) + turnIndex * 7;
    return TAKER_POSES[Math.abs(seed) % TAKER_POSES.length];
  }

  function applyTakerPose(player, turnIndex = 0) {
    const pose = chooseTakerPose(player, turnIndex);
    state.takerPose = pose;
    if (taker) {
      taker.dataset.pose = pose;
      taker.dataset.foot = player?.foot || "right";
      taker.dataset.style = player?.style || "direct";
      [...taker.classList].filter((name) => name.startsWith("taker-variation-")).forEach((name) => taker.classList.remove(name));
      taker.classList.add(`taker-variation-${(turnIndex % 5) + 1}`);
    }
    return pose;
  }


  function setShotStyle(style = "normal") { const selected=style==="panenka"?"panenka":"normal";state.shotStyle=selected;if(panenka){const active=selected==="panenka";panenka.classList.toggle("active",active);panenka.setAttribute("aria-pressed",String(active));const label=panenka.querySelector("small");if(label)label.textContent=active?"Selected for next kick":"Special next kick";} }
  function shotMechanics(target,player){const g=state.aimGesture||{distance:0,duration:0,speed:.42},w=Math.max(320,stage.clientWidth||640),df=clamp(g.distance/(w*.32),0,1),sf=clamp((g.speed-.08)/1.05,0,1),pp=player?.power??.78,edge=Math.max(Math.abs(target.x-.5),Math.abs(target.y-.5)),userPower=clamp(pp*.58+sf*.27+df*.15+edge*.04,.5,1),shotType=userPower>.83||sf>.72?"driven":"placed",spreadMultiplier=userPower>.91?1.18:userPower<.64?1.08:shotType==="placed"?.93:1.05;return{userPower,shotType,spreadMultiplier}}
  function captureAimGesture(start,end){if(!start||!end)return{distance:0,duration:0,speed:.42};const distance=Math.hypot(Number(end.clientX||0)-Number(start.clientX||0),Number(end.clientY||0)-Number(start.clientY||0)),duration=Math.max(16,Number(end.time||performance.now())-Number(start.time||performance.now()));return{distance,duration,speed:distance/duration}}

  function reactionLabel(dive){
    if(!dive)return"No movement";if(dive.source==="centre-hold"||dive.source==="stay-centre")return"Held the centre";
    if(dive.timing<-600)return"Very early gamble";if(dive.timing<-260)return"Committed early";if(dive.timing<-60)return"Good anticipation";
    if(dive.timing<=210)return"Sharp reaction";if(dive.timing<=350)return"Good reaction";
    if(dive.timing<=(state.currentReactionWindow||520))return"Late reaction";return"Too late";
  }

  function clearSaveFeedback() {
    const feedback = $("saveReactionFeedback");
    if (!feedback) return;
    feedback.hidden = true;
    feedback.textContent = "";
    delete feedback.dataset.outcome;
  }

  function saveFeedbackText(saved,saveType=""){
    if(!state.userDive)return"No save input registered";
    const rawMs=Math.round(state.userDive.timing);
    const timing=rawMs<0?Math.abs(rawMs)+" ms early":rawMs+" ms";
    const score=Number(state.userDive.reachScore);
    const precision=Number.isFinite(score)?score<=.48?"well positioned":score<=1?"full stretch":"just beyond reach":state.userDive.zone;
    const direction=Number(state.userDive.directionQuality);
    const read=Number.isFinite(direction)?direction>.92?"direction read":direction>.68?"partial read":"wrong read":"";
    return saved?timing+" · "+[read,precision,String(saveType||"save").toLowerCase()].filter(Boolean).join(" · "):timing+" · "+[read,precision].filter(Boolean).join(" · ");
  }

  function showSaveFeedback(text, outcome = "neutral") {
    const feedback = $("saveReactionFeedback");
    if (!feedback) return;
    feedback.textContent = text;
    feedback.dataset.outcome = outcome;
    feedback.hidden = false;
  }

  function nudgeShotDifficulty(target) {
    if (!target) return target;
    const settings = config();
    const nudged = { ...target };
    const edgeBias = nudged.x < .5 ? -1 : 1;
    const nearEdge = Math.max(Math.abs(nudged.x - .5), Math.abs(nudged.y - .5));
    if (nudged.x > .16 && nudged.x < .84 && nudged.y > .1 && nudged.y < .84) {
      const pressure = .013 + settings.edgeAccuracyPenalty * clamp(nearEdge * 1.6, .4, 1);
      nudged.x = clamp(nudged.x + edgeBias * pressure, 0.018, 0.982);
      if (nudged.y < .4) nudged.y = clamp(nudged.y - (.01 + settings.edgeAccuracyPenalty * .55), 0.018, 0.96);
    }
    return nudged;
  }

  function markerHtml(results) {
    const suddenActive = !state.finished && state.albionKicks >= 5 && state.palaceKicks >= 5;
    const total = Math.max(5, results.length + (suddenActive && results.length >= 5 ? 1 : 0));
    return Array.from({ length: total }, (_, index) => {
      if (!results[index]) return "<i></i>";
      return `<i class="${results[index].scored ? "goal-mark" : "miss-mark"}"></i>`;
    }).join("");
  }

  function currentRound() {
    const round = Math.max(state.albionKicks, state.palaceKicks) +
      (state.phase.startsWith("albion") && state.albionKicks === state.palaceKicks ? 1 : 0);
    return round <= 5 ? `${Math.max(1, round)}/5` : `SD ${round - 5}`;
  }

  function renderScore() {
    $("albionGoalCount").textContent = String(state.albionGoals);
    $("palaceGoalCount").textContent = String(state.palaceGoals);
    $("albionPenaltyMarkers").innerHTML = markerHtml(state.albionResults);
    $("palacePenaltyMarkers").innerHTML = markerHtml(state.palaceResults);
    $("shotCount").textContent = currentRound();
    if (miniScore) miniScore.textContent = `${state.albionGoals}–${state.palaceGoals}`;

    const sudden = state.albionKicks >= 5 && state.palaceKicks >= 5;
    if (sudden) {
      $("shootoutSituation").textContent =
        state.albionKicks === state.palaceKicks ? "Sudden death" : "Palace must respond";
    } else {
      const leftA = Math.max(0, 5 - state.albionKicks);
      const leftP = Math.max(0, 5 - state.palaceKicks);
      const nextSide = state.phase.startsWith("palace") ? "palace" : "albion";
      const albionCanClincheWithGoal = nextSide === "albion" && state.albionGoals + 1 > state.palaceGoals + leftP;
      const palaceCanClincheWithGoal = nextSide === "palace" && state.palaceGoals + 1 > state.albionGoals + leftA;
      const albionMustScore = nextSide === "albion" && state.palaceGoals > state.albionGoals + Math.max(0, leftA - 1);
      const palaceMustScore = nextSide === "palace" && state.albionGoals > state.palaceGoals + Math.max(0, leftP - 1);
      const albionSaveWins = nextSide === "palace" && state.albionGoals > state.palaceGoals + Math.max(0, leftP - 1);
      $("shootoutSituation").textContent = albionCanClincheWithGoal ? "Score to win"
        : palaceCanClincheWithGoal ? "Palace score to win"
        : albionSaveWins ? "Save to win"
        : albionMustScore ? "Score to stay alive"
        : palaceMustScore ? "Palace must score"
        : `${leftA} Albion · ${leftP} Palace left`;
    }
    const decisive = /win|stay alive|must score/i.test($("shootoutSituation").textContent);
    stage.classList.toggle("decisive-kick", decisive);
  }

  function setStatus(title, detail) {
    status.innerHTML = `<b>${title}</b><span>${detail}</span>`;
  }

  function showDecision(label, type) {
    decision.textContent = label;
    decision.className = `kick-decision-v10 result-${type}`;
    decision.hidden = false;
    window.setTimeout(() => { decision.hidden = true; }, reducedMotion() ? 520 : 1050);
  }

  function setReticle(nx, ny, geometryReady = false) {
    if (!geometryReady) syncGoalBox();
    state.aim.x = clamp(nx, -AIM_MARGIN, 1 + AIM_MARGIN);
    // There is no useful aiming area below the goal line, but the crossbar can be missed high.
    state.aim.y = clamp(ny, -AIM_MARGIN, 0.995);
    const sx = goalBox.left + state.aim.x * goalBox.width;
    const sy = goalBox.top + state.aim.y * goalBox.height;
    reticle.style.left = `${sx * 100}%`;
    reticle.style.top = `${sy * 100}%`;
    const preview = classifyFrame(state.aim);
    reticle.classList.toggle("aim-woodwork", preview === "woodwork");
    reticle.classList.toggle("aim-outside", preview === "miss");
    reticle.classList.toggle("aim-low", !preview && state.aim.y >= .84);
    stage.dataset.aimRisk = preview || "inside";
    if (aimRiskLabel) {
      const text = preview === "woodwork" ? "FRAME" : preview === "miss" ? (state.aim.y < 0 ? "OVER" : "WIDE") : state.aim.y >= .84 ? "LOW SHOT" : "ON TARGET";
      aimRiskLabel.textContent = text;
      aimRiskLabel.dataset.risk = preview || "inside";
    }
  }

  function eventGoalPoint(event, tolerance = AIM_MARGIN) {
    syncGoalBox();
    const rect = stage.getBoundingClientRect();
    const sx = (event.clientX - rect.left) / Math.max(1, rect.width);
    const sy = (event.clientY - rect.top) / Math.max(1, rect.height);
    const allowedTolerance = Math.max(AIM_MARGIN, tolerance);
    const padX = goalBox.width * allowedTolerance;
    const padY = goalBox.height * allowedTolerance;
    // Fingertips obscure the painted baseline. Accept a touch just *under*
    // the white line (up to 28px of grass) as the lowest portion of the goal,
    // rather than rejecting the bottom corners.
    const lowTouchSlop = mobilePenaltyLayout()
      ? Math.min(28, Math.max(18, rect.height * .05)) / Math.max(1, rect.height) : 0;
    const inside =
      sx >= goalBox.left - padX && sx <= goalBox.left + goalBox.width + padX &&
      sy >= goalBox.top - padY && sy <= goalBox.top + goalBox.height + lowTouchSlop;
    const rawX = (sx - goalBox.left) / Math.max(.001, goalBox.width);
    const rawY = (sy - goalBox.top) / Math.max(.001, goalBox.height);
    return {
      inside,
      strictInside:
        sx >= goalBox.left && sx <= goalBox.left + goalBox.width &&
        sy >= goalBox.top && sy <= goalBox.top + goalBox.height,
      x: clamp(rawX, -AIM_MARGIN, 1 + AIM_MARGIN),
      y: clamp(rawY, -AIM_MARGIN, 0.995),
    };
  }

  function eventStagePoint(event) {
    syncGoalBox();
    const rect = stage.getBoundingClientRect();
    const sx = clamp((event.clientX - rect.left) / Math.max(1, rect.width), 0, 1);
    const sy = clamp((event.clientY - rect.top) / Math.max(1, rect.height), 0, 1);
    const goalX = clamp((sx - goalBox.left) / goalBox.width, .015, .985);
    const goalY = clamp((sy - goalBox.top) / goalBox.height, .02, .98);
    return { sx, sy, x: goalX, y: goalY };
  }

  function mobileTapGoalPoint(event) {
    const strict = eventGoalPoint(event, .04);
    if (strict.inside) return { x: strict.x, y: strict.y };
    const stagePoint = eventStagePoint(event);
    const x = stagePoint.sx < .39 ? .12 : stagePoint.sx > .61 ? .88 : .5;
    const y = stagePoint.sy < goalBox.top + goalBox.height * .52 ? .3 : .67;
    return { x, y };
  }

  function showSwipeTrail(start, current) {
    if (!swipeTrail || !start || !current || reducedMotion()) return;
    const rect = stage.getBoundingClientRect();
    const x1 = clamp(start.clientX - rect.left, 0, rect.width);
    const y1 = clamp(start.clientY - rect.top, 0, rect.height);
    const x2 = clamp(current.clientX - rect.left, 0, rect.width);
    const y2 = clamp(current.clientY - rect.top, 0, rect.height);
    const dx = x2 - x1;
    const dy = y2 - y1;
    const length = Math.hypot(dx, dy);
    swipeTrail.hidden = length < 4;
    swipeTrail.style.left = `${x1}px`;
    swipeTrail.style.top = `${y1}px`;
    swipeTrail.style.width = `${Math.max(4, length)}px`;
    swipeTrail.style.transform = `rotate(${Math.atan2(dy, dx)}rad)`;
  }

  let swipeTrailHideTimer = 0;
  function hideSwipeTrail(delay = 0) {
    if (!swipeTrail) return;
    window.clearTimeout(swipeTrailHideTimer);
    if (delay > 0) {
      swipeTrailHideTimer = window.setTimeout(() => hideSwipeTrail(), delay);
      return;
    }
    swipeTrail.hidden = true;
    swipeTrail.style.width = "0";
  }

  function cancelAnimations() {
    currentAnimations.forEach((animation) => {
      try { animation.cancel(); } catch {}
    });
    currentAnimations = [];
    [ball, ballShadow, keeper, taker, referee, celebrationPlayers].forEach((element) => {
      element?.getAnimations().forEach((animation) => animation.cancel());
    });
  }

  function keeperDimensions() {
    // SVG elements do not reliably expose offsetWidth/offsetHeight in all
    // browsers (particularly WebKit). The old 10.8%-of-stage fallback could
    // underestimate the keeper by 20px+ on mobile and place him in front.
    // A resolved CSS width is stable even while the figure is being animated.
    const resolvedWidth = window.getComputedStyle(keeper).width;
    const cssWidth = resolvedWidth.endsWith("px") ? Number.parseFloat(resolvedWidth) : NaN;
    const width = cssWidth > 0 && Number.isFinite(cssWidth)
      ? cssWidth
      : keeper.clientWidth || keeper.getBoundingClientRect().width || stage.clientWidth * .145;
    // The keeper SVG has viewBox 180x250 and CSS auto height.
    // Always derive height from that ratio; browser SVG offsets can be absent.
    return { width, height: width * (250 / 180) };
  }

  let lastKeeperScenicWidth = 0;
  function positionKeeperOnLine(keepLateral = false) {
    if (!stage.clientHeight) return;
    syncGoalBox();
    const goalHeight = goalBox.height * stage.clientHeight;
    // The SVG's visibly occupied area is y20 to y229 of a 250-unit viewBox.
    const keeperWidth = clamp(goalHeight * .78 * 180 / 209, 40, 122);
    if (Math.abs(keeperWidth - lastKeeperScenicWidth) > .4) {
      keeper.style.setProperty("--keeper-scenic-width", `${keeperWidth.toFixed(2)}px`);
      lastKeeperScenicWidth = keeperWidth;
    }
    const dimensions = keeperDimensions();
    // Pitch SVG goal line = y315 / 650. All goal CSS breakpoints align the front
    // of the frame with that mark. Do not anchor to the net's rear perspective.
    const goalLineY = PITCH_GOAL_LINE_RATIO * stage.clientHeight;
    // Both post bases and boots meet the same white-line centre (315/650).
    // A 1–2px optical inset lets the paint remain visible beneath the soles
    // rather than leaving the keeper visibly floating behind it on mobile.
    const lineInset = mobilePenaltyLayout()
      ? Math.min(2, Math.max(1, stage.clientHeight * .0035))
      : 0.7;
    const top = goalLineY - dimensions.height * keeperBootRatio - lineInset;
    keeper.style.left = keepLateral && keeper.style.left ? keeper.style.left : "50%";
    keeper.style.setProperty("--keeper-lateral-position", keeper.style.left);
    keeper.style.top = `${top}px`;
    keeper.style.transform = "translateX(-50%)";
    stage.style.setProperty("--keeper-line-y", `${goalLineY}px`);
    stage.style.setProperty("--keeper-boot-line-inset", `${lineInset}px`);
  }

  // Mouse and touch movement before the whistle can move the keeper sideways,
  // but cannot invoke a dive. His feet retain the same goal-line anchor.
  function shuffleKeeperOnLine(point) {
    if (state.phase !== "palace-prewhistle" || state.userDive || state.pendingDive) return;
    positionKeeperOnLine(true);
    const width = Math.max(1, stage.clientWidth);
    const available = Math.max(0, (goalBox.width * width - keeperDimensions().width * 1.1) / 2);
    const travel = Math.min(available, goalBox.width * width * (mobilePenaltyLayout() ? .19 : .23));
    const offset = (clamp(point.x, 0, 1) - .5) * travel * 2;
    keeper.style.transition = reducedMotion() ? "none" : "left 115ms ease-out";
    keeper.style.left = `${(50 + offset / width * 100).toFixed(3)}%`;
    keeper.style.setProperty("--keeper-lateral-position", keeper.style.left);
  }

  function resetCrowd() {
    stage.classList.remove(
      "crowd-hush", "crowd-albion-cheer", "crowd-palace-cheer", "crowd-gasp",
      "shootout-win-albion", "shootout-win-palace", "save-celebration", "goal-celebration",
    );
  }

  function crowdReaction(kind, duration = 1550) {
    stage.classList.remove("crowd-hush", "crowd-albion-cheer", "crowd-palace-cheer", "crowd-gasp");
    if (kind) stage.classList.add(kind);
    if (kind && kind !== "crowd-hush") {
      window.setTimeout(() => stage.classList.remove(kind), reducedMotion() ? 300 : duration);
    }
  }

  function resetVisuals() {
    cancelAnimations();
    clearSaveFeedback();
    if (state.collisionFrame) cancelAnimationFrame(state.collisionFrame);
    state.collisionFrame = 0;
    ball.style.left = `${ballStart.x * 100}%`;
    ball.style.top = `${ballStart.y * 100}%`;
    ball.style.opacity = "1";
    ball.style.transform = "translate(-50%,-50%) scale(1) rotate(0deg)";
    if (ballShadow) {
      ballShadow.style.left = `${ballStart.x * 100}%`;
      ballShadow.style.top = `${(ballStart.y + .012) * 100}%`;
      ballShadow.style.opacity = "1";
      ballShadow.style.transform = "translate(-50%,-50%) scale(1)";
    }
    setTakerReadyPosition();
    taker.style.opacity = "1";
    taker.style.visibility = "";
    referee.style.left = "89%";
    referee.style.top = "42.8%";
    referee.style.transform = "translate(-50%,0)";
    keeper.style.opacity = "1";
    window.clearTimeout(state.centreHoldTimer);
    state.centreHoldTimer = 0;
    state.centreHoldPoint = null;
    keeper.querySelectorAll(".keeper-arm,.keeper-lower-arm,.keeper-leg,.keeper-lower-leg,.keeper-body-group,.keeper-head-group").forEach((part) => { part.style.transform = ""; });
    taker.querySelectorAll(".taker-arm,.taker-lower-arm,.taker-leg,.taker-lower-leg,.taker-root").forEach((part) => { part.style.transform = ""; });
    referee.querySelectorAll(".referee-arm,.referee-leg,.referee-root,.referee-head-group").forEach((part) => { part.style.transform = ""; });
    stage.classList.remove("palace-kick", "pre-whistle-save-window", "is-save-window", "is-locked", "is-waiting", "is-aiming", "is-drag-aiming", "placing-ball");
    if (preWhistleControls) preWhistleControls.hidden = true;
    if (lowShotControls) lowShotControls.hidden = true;
    hidePitchPointer();
    goalMouth.classList.remove("net-hit", "net-hit-left", "net-hit-right", "net-hit-high", "net-hit-low", "net-hit-centre");
    goalMouth.style.removeProperty("--hit-x");
    goalMouth.style.removeProperty("--hit-y");
    cue.hidden = true;
    decision.hidden = true;
    if (celebrationPlayers) celebrationPlayers.hidden = true;
    if (confetti) confetti.hidden = true;
    resetCrowd();
    hideSwipeTrail();
    if (saveImpact) { saveImpact.hidden = true; saveImpact.className = "save-impact"; }
    if (keeperChoiceMarker) keeperChoiceMarker.hidden = true;
    if (aimRiskLabel) { aimRiskLabel.textContent = "ON TARGET"; aimRiskLabel.dataset.risk = "inside"; }
    stage.removeAttribute("data-runup");
    if (turfKick) { turfKick.hidden = true; turfKick.className = "turf-kick"; }
    state.saveResolutionLocked = false;
    stage.classList.remove("crossbar-contact", "save-contact", "contact-armed", "save-replay", "camera-replay", "camera-runup", "camera-contact", "second-ball-live", "referee-checking", "referee-observing", "bottle-reading");
    keeperBottle?.classList.remove("is-read");
    clearTakerPose();
    positionKeeperOnLine();
  }

  function animateElement(element, keyframes, options = {}) {
    if (!element) return null;
    const safeOptions = reducedMotion()
      ? { ...options, duration: Math.min(130, Number(options.duration) || 130) }
      : options;
    const animation = element.animate(keyframes, { fill: "forwards", easing: "ease-out", ...safeOptions });
    currentAnimations.push(animation);
    return animation;
  }

  function stagePoint(goalPoint) {
    syncGoalBox();
    return {
      x: goalBox.left + goalPoint.x * goalBox.width,
      y: goalBox.top + goalPoint.y * goalBox.height,
    };
  }

  function shuffled(values) {
    const copy = [...values];
    for (let i = copy.length - 1; i > 0; i -= 1) {
      const j = Math.floor(Math.random() * (i + 1));
      [copy[i], copy[j]] = [copy[j], copy[i]];
    }
    return copy;
  }

  function chooseRunUpProfile(foot = "right", style = "direct") {
    if (!runUpProfileBag.length) {
      const weighted = style === "stutter"
        ? ["stutter", "angle", "straight", "reverse", "stutter"]
        : style === "quick"
          ? ["angle", "straight", "angle", "reverse", "stutter"]
          : style === "measured"
            ? ["angle", "straight", "reverse", "angle", "stutter"]
            : ["straight", "angle", "reverse", "angle", "stutter"];
      runUpProfileBag = shuffled(weighted);
      if (runUpProfileBag.at(-1) === lastRunUpProfile && runUpProfileBag.length > 1) {
        [runUpProfileBag[0], runUpProfileBag[runUpProfileBag.length - 1]] = [runUpProfileBag[runUpProfileBag.length - 1], runUpProfileBag[0]];
      }
    }
    const profile = runUpProfileBag.pop();
    lastRunUpProfile = profile;
    return profile;
  }

  function runUpLabel(foot, profile) {
    const footLabel = foot === "left" ? "Left foot" : "Right foot";
    const profileLabels = {
      angle: "natural angle",
      straight: "straight run-up",
      reverse: "curved approach",
      stutter: "stuttered approach",
    };
    return `${footLabel} · ${profileLabels[profile] || "natural run-up"}`;
  }

  function setApproachLabel(foot, profile) {
    const label = $("penaltyApproach");
    if (label) label.textContent = runUpLabel(foot, profile);
  }
  function shotPowerFor(player,target){
    const fallback=player?.style==="quick"?.87:player?.style==="measured"?.80:.84;
    const base=clamp(Number(player?.power??fallback),.72,.94);
    const cornerLoad=Math.min(1,Math.abs((target?.x??.5)-.5)*1.55+Math.max(0,.45-(target?.y??.55))*.65);
    return clamp(base+cornerLoad*.025,.72,.95);
  }

  function reactionWindowFor(player,target){
    const power=shotPowerFor(player,target);
    const cornerLoad=Math.min(1,Math.abs((target?.x??.5)-.5)*1.5+Math.max(0,.42-(target?.y??.55))*.7);
    return Math.round(clamp(655-(power-.72)*540-cornerLoad*55+(isMobilePenalty()?90:0),495,isMobilePenalty()?735:620));
  }

  function shotFlightFor(player,target){
    const power=shotPowerFor(player,target);
    const cornerLoad=Math.min(1,Math.abs((target?.x??.5)-.5)*1.45+Math.max(0,.44-(target?.y??.55))*.55);
    return Math.round(clamp(905-power*185-cornerLoad*35,690,790));
  }

  function runUpClue(target,player,foot,profile){
    if(!target)return "Watch the planting foot and hips";
    const disguise=clamp(Number(player?.disguise??.58),.2,.9);
    const trueSide=target.x<.42?"left":target.x>.58?"right":"centre";
    const falseSide=trueSide==="left"?"right":trueSide==="right"?"left":Math.random()<.5?"left":"right";
    const neutral=Math.random()<(.18+disguise*.16);
    const truthful=Math.random()<clamp(.84-disguise*.43-(profile==="stutter"?.11:profile==="reverse"?.07:0),.38,.72);
    const shownSide=neutral?"unclear":truthful?trueSide:falseSide;
    const body=target.y<.40?"The chest stays tall":target.y>.67?"The final stride drops slightly":"The hips stay fairly level";
    const plant=shownSide==="unclear"?"the planting foot gives little away":"the planting foot hints "+shownSide;
    const warning=profile==="stutter"?"The stutter can disguise the finish":profile==="reverse"?"The curved approach can sell the wrong corner":disguise>.7?"This taker disguises direction well":"The cue is useful, not certain";
    return body+"; "+plant+". "+warning+".";
  }

  function animateKeeperSetStep(target,player,profile){
    if(reducedMotion()||!keeper)return;
    const disguise=clamp(Number(player?.disguise??.58),.2,.9);
    const actual=target.x<.43?-1:target.x>.57?1:0;
    const truthful=Math.random()>disguise*.42;
    const read=truthful?actual:(actual===0?(Math.random()<.5?-1:1):-actual);
    const shift=read*(2.2+Math.random()*2.6);
    const body=keeper.querySelector(".keeper-body-group");
    const leftArm=keeper.querySelector(".keeper-arm-left");
    const rightArm=keeper.querySelector(".keeper-arm-right");
    const leftLeg=keeper.querySelector(".keeper-leg-left");
    const rightLeg=keeper.querySelector(".keeper-leg-right");
    const duration=profile==="stutter"?760:640;
    animateElement(keeper,[
      {transform:"translateX(-50%) translate(0,0)"},
      {transform:"translateX(-50%) translate("+shift+"px,1px)",offset:.24},
      {transform:"translateX(-50%) translate("+(shift*.42)+"px,3px)",offset:.54},
      {transform:"translateX(-50%) translate("+(-shift*.10)+"px,1px)",offset:.78},
      {transform:"translateX(-50%) translateY(0)"}
    ],{duration,easing:"cubic-bezier(.22,.55,.25,1)"});
    if(body)animateElement(body,[
      {transform:"translate(0,0) scaleY(1)"},
      {transform:"translate("+(shift*.16)+"px,3px) scale(1.015,.955)",offset:.42},
      {transform:"translate("+(shift*.05)+"px,1px) scale(1,.985)",offset:.72},
      {transform:"translate(0,0) scaleY(1)"}
    ],{duration});
    [leftArm,rightArm].forEach((arm,index)=>arm&&animateElement(arm,[
      {transform:"rotate(0deg)"},
      {transform:`rotate(${index?8:-8}deg)`,offset:.38},
      {transform:`rotate(${index?4:-4}deg)`,offset:.7},
      {transform:"rotate(0deg)"}
    ],{duration}));
    [leftLeg,rightLeg].forEach((leg,index)=>leg&&animateElement(leg,[
      {transform:"rotate(0deg) translateY(0)"},
      {transform:`rotate(${index?-8:8}deg) translateY(3px)`,offset:.42},
      {transform:`rotate(${index?-4:4}deg) translateY(1px)`,offset:.74},
      {transform:"rotate(0deg) translateY(0)"}
    ],{duration}));
  }

  function resolveKeeperSave(target,dive,shot){
    if(!dive)return{saved:false,saveType:"",distance:Infinity,reach:0,edge:false,reachScore:Infinity,timingQuality:0,directionQuality:0};
    const settings=config(),timing=dive.timing,reactionWindow=shot.reactionWindow;
    const rawX=Number.isFinite(dive.rawX)?dive.rawX:dive.x,rawY=Number.isFinite(dive.rawY)?dive.rawY:dive.y;
    const targetCentre=Math.abs(target.x-.5)<.135,diveCentre=Math.abs(rawX-.5)<.16;
    const stayedCentral=["centre-hold","stay-centre"].includes(dive.source);

    let timingFactor=1;
    if(timing<-650)timingFactor=.62; else if(timing<-380)timingFactor=.76; else if(timing<-80)timingFactor=.91;
    else if(timing<=190)timingFactor=1.08; else if(timing<=330)timingFactor=.98; else if(timing<=reactionWindow)timingFactor=.78; else timingFactor=.54;

    const targetSide=target.x<.40?-1:target.x>.60?1:0,diveSide=rawX<.40?-1:rawX>.60?1:0;
    const targetHeight=target.y<.34?-1:target.y>.67?1:0,diveHeight=rawY<.34?-1:rawY>.67?1:0;
    const sameSide=targetSide===diveSide,oppositeSide=targetSide!==0&&diveSide!==0&&targetSide!==diveSide;
    const heightGap=Math.abs(targetHeight-diveHeight);
    const sideRead=oppositeSide?.42:sameSide?1:(targetCentre&&diveCentre?1:.74);
    const heightRead=heightGap===0?1:heightGap===1?.82:.58;
    const directionQuality=clamp(sideRead*heightRead,.24,1);

    const powerFactor=clamp(1-(shot.power-.75)*.52,.89,1.02);
    const heightFactor=target.y<.27?.91:target.y>.73?.97:1;
    const sideFactor=Math.abs(target.x-.5)>.39?.90:1;
    const anticipationBoost=timing< -90&&timing> -560&&sameSide?1.045:1;
    const cleanReachX=Math.max(.085,settings.saveRadius*timingFactor*powerFactor*sideFactor*sideRead*anticipationBoost+(sameSide&&heightGap===0?settings.sameSideBonus:0));
    const cleanReachY=Math.max(.08,settings.saveRadius*.92*timingFactor*powerFactor*heightFactor*heightRead);
    const tipBonus=settings.fingertipMargin*clamp(timingFactor,.72,1.06);
    const tipReachX=cleanReachX+tipBonus*(sameSide?1:.68);
    const tipReachY=cleanReachY+tipBonus*.82;

    const dx=Math.abs(target.x-dive.x),dy=Math.abs(target.y-dive.y);
    const cleanScore=Math.hypot(dx/cleanReachX,dy/cleanReachY);
    const fingertipScore=Math.hypot(dx/tipReachX,dy/tipReachY);
    const distance=Math.hypot(target.x-dive.x,(target.y-dive.y)*.9);
    const cleanReach=Math.sqrt(cleanReachX*cleanReachY);
    const fingertipReach=Math.sqrt(tipReachX*tipReachY);
    const bodyBlock=targetCentre&&diveCentre&&Math.abs(target.y-dive.y)<.29&&timing<reactionWindow;
    const centralHold=stayedCentral&&targetCentre&&target.y>.30&&target.y<.88&&shot.power<.93;
    const saved=centralHold||bodyBlock||fingertipScore<=1;

    dive.timingQuality=timingFactor;
    dive.directionQuality=directionQuality;
    dive.reachScore=fingertipScore;

    if(!saved)return{saved:false,saveType:"",distance,reach:fingertipReach,edge:false,reachScore:fingertipScore,timingQuality:timingFactor,directionQuality};
    const edge=!centralHold&&!bodyBlock&&cleanScore>1;
    let saveType="";
    if(centralHold)saveType=target.y>.67?"LEG SAVE":target.y<.38&&shot.power<.84?"CATCH":"BLOCKED";
    else if(edge)saveType="FINGERTIP SAVE";
    else if(target.y>.69)saveType="LEG SAVE";
    else if(target.y<.31)saveType="PALMED OVER";
    else if(Math.abs(target.x-.5)>.27)saveType="PARRIED WIDE";
    else if(cleanScore<.46&&timing>=-120&&timing<270&&shot.power<.86)saveType="CATCH";
    else if(bodyBlock)saveType="BLOCKED";
    else saveType="PARRIED";
    return{saved:true,saveType,distance,reach:edge?fingertipReach:cleanReach,edge,reachScore:fingertipScore,timingQuality:timingFactor,directionQuality};
  }

  function animateRunUp(isPalace, foot = "right", target = null, style = "direct", profile = chooseRunUpProfile(foot, style)) {
    clearTakerPose();
    setApproachLabel(foot, profile);
    const footDirection = foot === "left" ? -1 : 1;
    const settings = config();
    const targetBias = target ? (target.x - .5) * 20 * settings.cueStrength : 0;
    const mobileRun = mobilePenaltyLayout();
    const desktopBase = isPalace ? Math.round(940 * settings.runUpScale) : style === "quick" ? 720 : style === "measured" ? 850 : 790;
    const mobileBase = isPalace ? Math.round(1220 * settings.runUpScale) : style === "quick" ? 980 : style === "measured" ? 1220 : style === "stutter" ? 1280 : 1130;
    const baseDuration = mobileRun ? mobileBase : desktopBase;
    const duration = Math.round(baseDuration * (profile === "stutter" ? 1.14 : profile === "straight" ? .96 : profile === "reverse" ? 1.06 : 1));
    stage.classList.add("camera-runup");
    window.setTimeout(()=>stage.classList.remove("camera-runup"),reducedMotion()?120:duration+100);
    const refereeHead=referee?.querySelector(".referee-head-group");
    if(refereeHead) animateElement(refereeHead,[
      {transform:"rotate(-4deg)"},
      {transform:`rotate(${footDirection*5}deg)`,offset:.42},
      {transform:`rotate(${footDirection*9}deg)`,offset:.78},
      {transform:"rotate(2deg)"}
    ],{duration,easing:"ease-out"});
    stage.classList.toggle("palace-kick", isPalace);
    stage.dataset.runup = profile;
    const root = taker.querySelector(".taker-root");
    const kickingLeg = taker.querySelector(foot === "left" ? ".taker-leg-left" : ".taker-leg-right");
    const standingLeg = taker.querySelector(foot === "left" ? ".taker-leg-right" : ".taker-leg-left");
    const kickingLowerLeg = kickingLeg?.querySelector(".taker-lower-leg");
    const standingLowerLeg = standingLeg?.querySelector(".taker-lower-leg");
    const standingBoot = standingLeg?.querySelector(".taker-boot");
    const kickingBoot = kickingLeg?.querySelector(".taker-boot");
    const balanceArm = taker.querySelector(foot === "left" ? ".taker-arm-right" : ".taker-arm-left");
    const trailingArm = taker.querySelector(foot === "left" ? ".taker-arm-left" : ".taker-arm-right");
    const profileStart = {
      angle: -footDirection * 34,
      straight: footDirection * 2,
      reverse: footDirection * 28,
      stutter: -footDirection * 25,
    }[profile] ?? -footDirection * 31;
    const styleOffset = style === "quick" ? -footDirection * 4 : style === "measured" ? footDirection * 2 : 0;
    const startX = profileStart + styleOffset;
    const readyLeft = Number.parseFloat(taker.style.left) || 50;
    const readyCentreCorrection = mobileRun ? (50 - readyLeft) * (stage.clientWidth / 100) : 0;
    const contactOffset = targetBias + footDirection * 5 + readyCentreCorrection;
    // Derive contact from the rendered ball and boot positions so the standing
    // foot arrives beside the ball rather than the body passing in front of it.
    let contactLift = -39;
    if (mobileRun) {
      const ballRect = ball.getBoundingClientRect();
      const bootRect = kickingBoot?.getBoundingClientRect() || standingBoot?.getBoundingClientRect();
      if (bootRect?.height && ballRect?.height) {
        const ballContactY = ballRect.top + ballRect.height * .58;
        const bootContactY = bootRect.top + bootRect.height * .72;
        contactLift = Math.round(clamp(ballContactY - bootContactY, -stage.clientHeight * .29, 10));
      } else {
        contactLift = -58;
      }
    }
    const runStartY = mobileRun ? 0 : 20;
    const runMidY = mobileRun ? Math.round(contactLift * .31) : 7;
    const runNearY = mobileRun ? Math.round(contactLift * .68) : -10;
    const followLift = contactLift - (mobileRun ? 8 : 4);
    const startScale = mobileRun ? (style === "quick" || profile === "stutter" ? .935 : .91) : .965;
    const earlyScale = mobileRun ? .95 : .978;
    const stutter = profile === "stutter";
    const reverse = profile === "reverse";
    sound("footsteps");
    window.setTimeout(() => sound("footsteps"), reducedMotion() ? 30 : duration * .23);
    window.setTimeout(() => sound("footsteps"), reducedMotion() ? 60 : duration * (stutter ? .58 : .48));
    if (stutter) window.setTimeout(() => sound("footsteps"), reducedMotion() ? 75 : duration * .73);
    const runFrames = stutter ? [
      { transform: `translate(calc(-50% + ${startX}px),${runStartY}px) scale(${startScale})` },
      { transform: `translate(calc(-50% + ${startX * .76}px),${Math.round(contactLift * .12)}px) scale(${earlyScale})`, offset: .16 },
      { transform: `translate(calc(-50% + ${startX * .55}px),${Math.round(contactLift * .26)}px) scale(.972)`, offset: .32 },
      { transform: `translate(calc(-50% + ${startX * .42}px),${runMidY}px) scale(.985)`, offset: .46 },
      { transform: `translate(calc(-50% + ${startX * .38}px),${runMidY}px) scale(.985)`, offset: .58 },
      { transform: `translate(calc(-50% + ${footDirection * 5}px),${runNearY}px) scale(1.005)`, offset: .76 },
      { transform: `translate(calc(-50% + ${contactOffset}px),${contactLift}px) scale(1.018)`, offset: .91 },
      { transform: `translate(calc(-50% + ${contactOffset + footDirection * 11}px),${followLift}px) scale(1.005)` },
    ] : [
      { transform: `translate(calc(-50% + ${startX}px),${runStartY}px) scale(${startScale})` },
      { transform: `translate(calc(-50% + ${startX * (reverse ? .84 : .76)}px),${Math.round(contactLift * .13)}px) scale(${earlyScale})`, offset: .14 },
      { transform: `translate(calc(-50% + ${startX * (reverse ? .64 : .54)}px),${Math.round(contactLift * .29)}px) scale(.972)`, offset: .29 },
      { transform: `translate(calc(-50% + ${startX * (reverse ? .42 : .28)}px),${Math.round(contactLift * .48)}px) scale(.988)`, offset: .47 },
      { transform: `translate(calc(-50% + ${footDirection * (reverse ? 10 : 6)}px),${runNearY}px) scale(1.005)`, offset: .66 },
      { transform: `translate(calc(-50% + ${contactOffset * .35}px),${Math.round(contactLift * .86)}px) scale(1.018)`, offset: .8 },
      { transform: `translate(calc(-50% + ${contactOffset}px),${contactLift}px) scale(1.018)`, offset: .91 },
      { transform: `translate(calc(-50% + ${contactOffset + footDirection * 12}px),${followLift}px) scale(1.005)` },
    ];
    const run = animateElement(taker, runFrames, { duration, easing: stutter ? "cubic-bezier(.18,.48,.18,1)" : "cubic-bezier(.16,.58,.18,1)" });
    if (root) animateElement(root, [
      { transform: `rotate(${reverse ? footDirection * -4 : 0}deg) translateY(0)` },
      { transform: `rotate(${footDirection * -1.5}deg) translateY(-1px)`, offset: .28 },
      { transform: `rotate(${footDirection * 2.5}deg) translateY(0)`, offset: stutter ? .62 : .56 },
      { transform: `rotate(${footDirection * 6.5}deg) translateY(1px)`, offset: .8 },
      { transform: `rotate(${footDirection * 8}deg) translateY(0)` },
    ], { duration, easing: "cubic-bezier(.2,.5,.25,1)" });
    if (kickingLeg) animateElement(kickingLeg, [
      { transform: "rotate(0deg)" },
      { transform: `rotate(${footDirection * 9}deg)`, offset: .22 },
      { transform: `rotate(${footDirection * -18}deg)`, offset: stutter ? .61 : .52 },
      { transform: `rotate(${footDirection * -36}deg)`, offset: .72 },
      { transform: `rotate(${footDirection * 52}deg)`, offset: .9 },
      { transform: `rotate(${footDirection * 31}deg)` },
    ], { duration, easing: "cubic-bezier(.16,.64,.18,1)" });
    if (standingLeg) animateElement(standingLeg, [
      { transform: "rotate(0deg) translateY(0)" },
      { transform: `rotate(${footDirection * -5}deg) translateY(0)`, offset: .35 },
      { transform: `rotate(${footDirection * 4}deg) translateY(1px)`, offset: stutter ? .68 : .62 },
      { transform: `rotate(${footDirection * -2}deg) translateY(3px) scaleY(.985)`, offset: .8 },
      { transform: `rotate(${footDirection * 1.5}deg) translateY(2px) scaleY(.99)`, offset: .91 },
      { transform: `rotate(${footDirection * 5}deg) translateY(0) scaleY(1)` },
    ], { duration, easing: "cubic-bezier(.2,.58,.2,1)" });
    if (kickingLowerLeg) animateElement(kickingLowerLeg, [
      { transform: "rotate(0deg)" },
      { transform: `rotate(${footDirection * 14}deg)`, offset: .24 },
      { transform: `rotate(${footDirection * 31}deg)`, offset: stutter ? .63 : .54 },
      { transform: `rotate(${footDirection * -24}deg)`, offset: .73 },
      { transform: `rotate(${footDirection * 18}deg)`, offset: .9 },
      { transform: `rotate(${footDirection * 8}deg)` },
    ], { duration, easing: "cubic-bezier(.16,.62,.18,1)" });
    if (standingLowerLeg) animateElement(standingLowerLeg, [
      { transform: "rotate(0deg)" },
      { transform: `rotate(${footDirection * 7}deg)`, offset: .38 },
      { transform: `rotate(${footDirection * -11}deg)`, offset: stutter ? .72 : .7 },
      { transform: `rotate(${footDirection * -16}deg)`, offset: .82 },
      { transform: `rotate(${footDirection * -8}deg)` },
    ], { duration, easing: "cubic-bezier(.18,.6,.2,1)" });
    if (standingBoot) animateElement(standingBoot, [
      { transform: "rotate(0deg) translate(0,0)" },
      { transform: `rotate(${footDirection * -3}deg) translate(0,0)`, offset: .58 },
      { transform: `rotate(${footDirection * (target && target.x < .34 ? 10 : target && target.x > .66 ? 4 : 7)}deg) translate(${footDirection * 2.5}px,1px)`, offset: .8 },
      { transform: `rotate(${footDirection * 5}deg) translate(${footDirection}px,1px)`, offset: .92 },
      { transform: `rotate(${footDirection * 2}deg) translate(0,0)` },
    ], { duration, easing: "cubic-bezier(.18,.62,.2,1)" });
    if (kickingBoot) animateElement(kickingBoot, [
      { transform: "rotate(0deg)" },
      { transform: `rotate(${footDirection * -8}deg)`, offset: .5 },
      { transform: `rotate(${footDirection * 18}deg) scaleY(.98)`, offset: .74 },
      { transform: `rotate(${footDirection * (target && target.y < .38 ? 28 : 20)}deg) scaleY(.96)`, offset: .9 },
      { transform: `rotate(${footDirection * 14}deg)` },
    ], { duration, easing: "cubic-bezier(.16,.64,.18,1)" });
    if (balanceArm) animateElement(balanceArm, [
      { transform: "rotate(0deg) translateY(0)" },
      { transform: `rotate(${footDirection * -14}deg) translateY(-1px)`, offset: .24 },
      { transform: `rotate(${footDirection * -42}deg) translateY(-2px)`, offset: stutter ? .72 : .69 },
      { transform: `rotate(${footDirection * -56}deg) translateY(-1px)`, offset: .87 },
      { transform: `rotate(${footDirection * -28}deg) translateY(0)` },
    ], { duration, easing: "cubic-bezier(.16,.58,.18,1)" });
    if (trailingArm) animateElement(trailingArm, [
      { transform: "rotate(0deg) translateY(0)" },
      { transform: `rotate(${footDirection * 12}deg) translateY(1px)`, offset: .3 },
      { transform: `rotate(${footDirection * 28}deg) translateY(-1px)`, offset: stutter ? .73 : .7 },
      { transform: `rotate(${footDirection * 20}deg) translateY(-1px)`, offset: .9 },
      { transform: `rotate(${footDirection * 8}deg) translateY(0)` },
    ], { duration, easing: "cubic-bezier(.18,.6,.2,1)" });
    window.setTimeout(() => {
      if (style === "direct" || style === "quick") showTurfKick(foot, style === "direct" ? 1.18 : 1);
    }, Math.max(40, duration * .86));
    return { animation: run, duration, profile };
  }

  function ballScaleAt(point, { saved = false, miss = false } = {}) {
    const depth = clamp((point.y - goalBox.top) / Math.max(.001, ballStart.y - goalBox.top), 0, 1);
    let scale = .43 + depth * .57;
    if (point.y < goalBox.top + goalBox.height * .28) scale *= .91;
    if (saved) scale *= 1.08;
    if (miss) scale *= .96;
    return clamp(scale, .38, 1.08);
  }

  function ballTransform(scaleX, scaleY = scaleX) {
    return `translate(-50%,-50%) scale(${scaleX},${scaleY})`;
  }

  function animateBall(target, duration, saved = false, miss = false, shotType = "driven", options = {}) {
    const point = stagePoint(target);
    const panenkaShot = shotType === "panenka";
    const placedShot = shotType === "placed";
    const from = options.from || ballStart;
    const startScale = ballScaleAt(from, { saved: false, miss: false });
    const endScale = ballScaleAt(point, { saved, miss });
    const mobileFlight = mobilePenaltyLayout();
    if (!options.silentKick) sound("kick");

    if (mobileFlight) {
      // Explicit mobile depth path: vertical travel dominates before the ball
      // develops its left/right direction. This prevents a sideways slide.
      const path = [
        { o: 0,    xf: 0,    yf: 0,    sf: 1.00, spin: 0 },
        { o: .08,  xf: .08, yf: .12, sf: .995, spin: 16 },
        { o: .22,  xf: .22, yf: .29, sf: .955, spin: 40 },
        { o: .44,  xf: .44, yf: .53, sf: .85, spin: 82 },
        { o: .70,  xf: .70, yf: .78, sf: .68, spin: 130 },
        { o: 1,    xf: 1, yf: 1, sf: endScale, spin: 185 },
      ];
      const liftAt = (factor, offset) => {
        const base = from.y + (point.y - from.y) * factor;
        if (panenkaShot) return base - Math.sin(Math.PI * factor) * .095;
        if (placedShot) return base - Math.sin(Math.PI * factor) * .012;
        return base;
      };
      const ballFrames = path.map((k, i) => {
        const x = from.x + (point.x - from.x) * k.xf;
        const y = liftAt(k.yf, k.o);
        const scale = i === path.length - 1 ? endScale : startScale * k.sf;
        const direction = point.x < from.x ? -1 : 1;
        const spinFactor = panenkaShot ? .12 : placedShot ? .33 : .7;
        return {
          left: `${x * 100}%`, top: `${y * 100}%`,
          transform: `translate(-50%,-50%) scale(${scale}) rotate(${direction * k.spin * spinFactor}deg)`, offset: k.o,
        };
      });
      if (ballShadow) {
        const shadowFrames = path.map((k, i) => {
          const x = from.x + (point.x - from.x) * k.xf;
          const groundY = from.y + (point.y - from.y) * Math.min(1, k.yf * .92) + .014;
          const opacity = i === path.length - 1 ? (saved ? .14 : .05) : Math.max(.08, .58 * (1 - k.o * .92));
          return {
            left: `${x * 100}%`, top: `${groundY * 100}%`, opacity,
            transform: ballTransform(Math.max(.25, startScale * (1 - k.o * .55))), offset: k.o,
          };
        });
        animateElement(ballShadow, shadowFrames, { duration, easing: "cubic-bezier(.16,.62,.22,1)" });
      }
      return animateElement(ball, ballFrames, { duration, easing: panenkaShot ? "cubic-bezier(.25,.4,.45,1)" : "linear" });
    }

    const midX = from.x + (point.x - from.x) * .52;
    const linearMidY = from.y + (point.y - from.y) * .52;
    const lift = panenkaShot ? .105 : placedShot ? .018 : 0;
    const midY = linearMidY - lift;
    const midScale = ballScaleAt({ x: midX, y: midY }, { saved, miss });
    if (ballShadow) {
      const shadowEndY = saved ? point.y + .025 : goalBox.top + goalBox.height + .012;
      const reboundNear = point.y > from.y;
      animateElement(ballShadow, [
        { left: `${from.x * 100}%`, top: `${(from.y + .012) * 100}%`, opacity: .72, transform: ballTransform(startScale) },
        { left: `${midX * 100}%`, top: `${(from.y - .01) * 100}%`, opacity: panenkaShot ? .14 : .28, transform: ballTransform(Math.max(.35, midScale * .7)), offset: .52 },
        { left: `${point.x * 100}%`, top: `${shadowEndY * 100}%`, opacity: saved ? .14 : reboundNear ? .38 : .06, transform: ballTransform(Math.max(.24, endScale * .55)) },
      ], { duration, easing: "cubic-bezier(.18,.58,.24,1)" });
    }
    return animateElement(ball, [
      { left: `${from.x * 100}%`, top: `${from.y * 100}%`, transform: ballTransform(startScale) },
      { left: `${(from.x + (point.x - from.x) * .045) * 100}%`, top: `${(from.y + (point.y - from.y) * .025) * 100}%`, transform: ballTransform(startScale * .92, startScale * 1.06), offset: .055 },
      { left: `${midX * 100}%`, top: `${midY * 100}%`, transform: ballTransform(midScale), offset: .52 },
      { left: `${point.x * 100}%`, top: `${point.y * 100}%`, transform: ballTransform(endScale) },
    ], { duration, easing: panenkaShot ? "cubic-bezier(.22,.42,.32,1)" : placedShot ? "cubic-bezier(.16,.5,.22,1)" : "linear" });
  }

  function animateBallApproach(target, duration, shotType = "driven") {
    const targetStage = stagePoint(target);
    const point = {
      x: ballStart.x + (targetStage.x - ballStart.x) * (mobilePenaltyLayout() ? .08 : .34),
      y: ballStart.y + (targetStage.y - ballStart.y) * (mobilePenaltyLayout() ? .58 : .34),
    };
    const startScale = ballScaleAt(ballStart);
    const endScale = ballScaleAt(point);
    sound("kick");
    if (ballShadow) animateElement(ballShadow, [
      { left: `${ballStart.x * 100}%`, top: `${(ballStart.y + .012) * 100}%`, opacity: .72, transform: ballTransform(startScale) },
      { left: `${point.x * 100}%`, top: `${(point.y + .018) * 100}%`, opacity: .34, transform: ballTransform(endScale * .72) },
    ], { duration, easing: "linear" });
    const mobileApproach = mobilePenaltyLayout();
    const approachDirection = targetStage.x < ballStart.x ? -1 : 1;
    const animation = animateElement(ball, [
      { left: `${ballStart.x * 100}%`, top: `${ballStart.y * 100}%`, transform: ballTransform(startScale) },
      { left: `${(ballStart.x + (point.x - ballStart.x) * (mobileApproach ? .006 : .08)) * 100}%`, top: `${(ballStart.y + (point.y - ballStart.y) * (mobileApproach ? .24 : .04)) * 100}%`, transform: mobileApproach ? `translate(-50%,-50%) scale(${startScale * .98}) rotate(${approachDirection * 45}deg)` : ballTransform(startScale * .92, startScale * 1.06), offset: .08 },
      { left: `${point.x * 100}%`, top: `${point.y * 100}%`, transform: mobileApproach ? `translate(-50%,-50%) scale(${endScale}) rotate(${approachDirection * 300}deg)` : ballTransform(endScale) },
    ], { duration, easing: mobileApproach ? "cubic-bezier(.15,.62,.2,1)" : "linear" });
    return { point, animation };
  }

  function elementStagePoint(element, anchorX = .5, anchorY = .5) {
    if (!element) return null;
    const stageRect = stage.getBoundingClientRect();
    const rect = element.getBoundingClientRect();
    if (!stageRect.width || !stageRect.height || !rect.width || !rect.height) return null;
    return {
      x: clamp((rect.left + rect.width * anchorX - stageRect.left) / stageRect.width, .005, .995),
      y: clamp((rect.top + rect.height * anchorY - stageRect.top) / stageRect.height, .005, .995),
    };
  }

  function midpoint(a, b) {
    if (!a) return b;
    if (!b) return a;
    return { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 };
  }

  function closestPoint(points, target) {
    return points.filter(Boolean).sort((a, b) => Math.hypot(a.x - target.x, a.y - target.y) - Math.hypot(b.x - target.x, b.y - target.y))[0] || null;
  }

  function saveContactDescriptor(saveType, target) {
    const targetStage = stagePoint(target);
    const leftGlove = keeper.querySelector('.keeper-arm-left .keeper-glove');
    const rightGlove = keeper.querySelector('.keeper-arm-right .keeper-glove');
    const leftBoot = keeper.querySelector('.keeper-leg-left .keeper-boot');
    const rightBoot = keeper.querySelector('.keeper-leg-right .keeper-boot');
    const leftShin = keeper.querySelector('.keeper-lower-leg-left');
    const rightShin = keeper.querySelector('.keeper-lower-leg-right');
    const shirt = keeper.querySelector('.keeper-shirt');
    const shorts = keeper.querySelector('.keeper-shorts');
    const palmAnchor = targetStage.x < .5 ? .38 : .62;
    const leftPalm = elementStagePoint(leftGlove, palmAnchor, .5);
    const rightPalm = elementStagePoint(rightGlove, palmAnchor, .5);
    const glovePoints = [leftPalm, rightPalm];
    if (saveType === 'CATCH') {
      const leading = closestPoint(glovePoints, targetStage);
      const support = leading === leftPalm ? rightPalm : leftPalm;
      const leadingElement = leading === leftPalm ? leftGlove : rightGlove;
      const supportElement = leading === leftPalm ? rightGlove : leftGlove;
      return {
        point: leading,
        element: leadingElement,
        supportElement,
        leadingPoint: leading,
        supportPoint: support,
        kind: 'glove',
        targetStage,
      };
    }
    if (['FINGERTIP SAVE','PARRIED','PARRIED WIDE','PALMED OVER'].includes(saveType)) {
      const point = closestPoint(glovePoints, targetStage);
      return { point, element: point === leftPalm ? leftGlove : rightGlove, kind: 'glove', targetStage };
    }
    if (saveType === 'LEG SAVE') {
      const candidates = [
        { point: elementStagePoint(leftBoot, .5, .38), element: leftBoot },
        { point: elementStagePoint(rightBoot, .5, .38), element: rightBoot },
        { point: elementStagePoint(leftShin, .5, .58), element: leftShin },
        { point: elementStagePoint(rightShin, .5, .58), element: rightShin },
      ];
      const selected = candidates.filter(item => item.point).sort((a,b) => Math.hypot(a.point.x-targetStage.x,a.point.y-targetStage.y)-Math.hypot(b.point.x-targetStage.x,b.point.y-targetStage.y))[0];
      return { point: selected?.point, element: selected?.element, kind: selected?.element?.classList.contains('keeper-boot') ? 'boot' : 'leg', targetStage };
    }
    const chest = elementStagePoint(shirt, .5, target.y > .62 ? .78 : .55);
    const hip = elementStagePoint(shorts, .5, .48);
    const point = target.y > .62 ? hip || chest : chest || hip;
    return { point, element: target.y > .62 ? shorts : shirt, kind: target.y > .62 ? 'body' : 'chest', targetStage };
  }

  function fallbackContactPoint(target, saveType, divePoint = null) {
    const centre = divePoint || state.userDive || { x: .5, y: .56 };
    let goalPoint;
    if (saveType === 'BLOCKED') goalPoint = { x: clamp(centre.x, .38, .62), y: clamp(target.y, .43, .68) };
    else if (saveType === 'LEG SAVE') goalPoint = { x: clamp((target.x + centre.x) / 2, .25, .75), y: clamp(Math.max(target.y, .69), .67, .86) };
    else goalPoint = { x: clamp(target.x + (centre.x - target.x) * .28, .025, .975), y: clamp(target.y + (centre.y - target.y) * .22, .035, .96) };
    return stagePoint(goalPoint);
  }

  function liveSavePoint(saveType, target, divePoint = null) {
    return saveContactDescriptor(saveType, target).point || fallbackContactPoint(target, saveType, divePoint);
  }

  function showSaveImpact(point, saveType) {
    if (!saveImpact) return;
    const position = point;
    saveImpact.hidden = false;
    saveImpact.className = `save-impact ${saveType === 'CATCH' ? 'catch-impact' : 'glove-impact'}`;
    saveImpact.style.left = `${position.x * 100}%`;
    saveImpact.style.top = `${position.y * 100}%`;
    stage.classList.add('save-contact');
    window.setTimeout(() => {
      saveImpact.hidden = true;
      stage.classList.remove('save-contact');
    }, reducedMotion() ? 90 : 230);
  }

  function recoilSavePart(descriptor, saveType, target) {
    const element = descriptor?.element;
    if (!element) return;
    const direction = target.x < .5 ? -1 : 1;
    const glove = descriptor.kind === 'glove';
    const boot = descriptor.kind === 'boot';
    animateElement(element, [
      { transform: getComputedStyle(element).transform === 'none' ? 'translate(0,0) rotate(0deg)' : getComputedStyle(element).transform },
      { transform: glove ? `translate(${direction * 2}px,2px) rotate(${direction * -9}deg) scale(.96,1.05)` : boot ? `translate(${direction * 3}px,2px) rotate(${direction * 7}deg)` : `translate(${direction}px,3px) scale(.98,1.03)`, offset: .45 },
      { transform: glove ? `translate(${direction}px,1px) rotate(${direction * -4}deg)` : 'translate(0,1px)' },
    ], { duration: reducedMotion() ? 110 : 260, easing: 'cubic-bezier(.15,.7,.2,1)' });
  }

  function setBallFrame(point, scale, squashX = 1, squashY = 1) {
    ball.style.left = `${point.x * 100}%`;
    ball.style.top = `${point.y * 100}%`;
    ball.style.opacity = '1';
    ball.style.transform = ballTransform(scale * squashX, scale * squashY);
  }

  function projectPointToSegment(point, start, end) {
    const dx = end.x - start.x;
    const dy = end.y - start.y;
    const lengthSq = dx * dx + dy * dy || 1;
    const t = clamp(((point.x - start.x) * dx + (point.y - start.y) * dy) / lengthSq, 0, 1);
    return { t, point: { x: start.x + dx * t, y: start.y + dy * t } };
  }

  function moveSavePartToContact(descriptor, collisionPoint, duration) {
    const stageRect = stage.getBoundingClientRect();
    const moveOne = (element, fromPoint, destination, side = 0) => {
      if (!element || !fromPoint) return null;
      const dx = (destination.x - fromPoint.x) * stageRect.width + side;
      const dy = (destination.y - fromPoint.y) * stageRect.height;
      element.classList.add('active-save-part');
      return animateElement(element, [
        { transform: 'translate(0px,0px) scale(1)' },
        { transform: `translate(${dx * .72}px,${dy * .72}px) scale(1.04)`, offset: .72 },
        { transform: `translate(${dx}px,${dy}px) scale(1.06)` },
      ], { duration, easing: 'cubic-bezier(.16,.72,.18,1)' });
    };
    if (descriptor.kind === 'glove' && descriptor.supportElement) {
      const ballHalf = Math.max(4, ball.getBoundingClientRect().width * .34);
      const leadSide = descriptor.leadingPoint?.x < descriptor.supportPoint?.x ? -ballHalf : ballHalf;
      moveOne(descriptor.element, descriptor.leadingPoint, collisionPoint, leadSide);
      moveOne(descriptor.supportElement, descriptor.supportPoint, collisionPoint, -leadSide);
    } else {
      moveOne(descriptor.element, descriptor.point, collisionPoint);
    }
  }

  function animateBallToLiveContact(target, duration, saveType, divePoint, from) {
    const startPoint = from || ballStart;
    const intended = stagePoint(target);
    const descriptor = saveContactDescriptor(saveType, target);
    const fallback = fallbackContactPoint(target, saveType, divePoint);
    const bodyPoint = descriptor.point || fallback;
    const projected = projectPointToSegment(bodyPoint, startPoint, intended);
    const collisionT = clamp(projected.t, saveType === 'LEG SAVE' ? .5 : .42, .94);
    const collisionPoint = {
      x: startPoint.x + (intended.x - startPoint.x) * collisionT,
      y: startPoint.y + (intended.y - startPoint.y) * collisionT,
    };
    const total = Math.max(reducedMotion() ? 150 : 390, duration);
    moveSavePartToContact(descriptor, collisionPoint, total * .92);
    const startTime = performance.now();
    if (state.collisionFrame) cancelAnimationFrame(state.collisionFrame);
    return new Promise((resolve) => {
      const frame = (now) => {
        const raw = clamp((now - startTime) / total, 0, 1);
        const eased = raw * raw * (3 - 2 * raw);
        const naturalPoint = {
          x: startPoint.x + (collisionPoint.x - startPoint.x) * eased,
          y: startPoint.y + (collisionPoint.y - startPoint.y) * eased,
        };
        const liveDescriptor = raw > .84 ? saveContactDescriptor(saveType, target) : descriptor;
        const livePoint = liveDescriptor.point || collisionPoint;
        const correctionRaw = clamp((raw - .88) / .12, 0, 1);
        const correction = correctionRaw * correctionRaw * (3 - 2 * correctionRaw);
        const point = {
          x: naturalPoint.x + (livePoint.x - naturalPoint.x) * correction,
          y: naturalPoint.y + (livePoint.y - naturalPoint.y) * correction,
        };
        if (raw > .76) stage.classList.add('contact-armed');
        const scale = ballScaleAt(point, { saved: true });
        setBallFrame(point, scale, raw > .88 ? .94 : 1, raw > .88 ? 1.06 : 1);
        if (ballShadow) {
          ballShadow.style.left = `${point.x * 100}%`;
          ballShadow.style.top = `${Math.min(.96, point.y + .028) * 100}%`;
          ballShadow.style.opacity = String(.34 - raw * .18);
          ballShadow.style.transform = ballTransform(Math.max(.25, scale * .56));
        }
        if (raw < 1) {
          state.collisionFrame = requestAnimationFrame(frame);
        } else {
          state.collisionFrame = 0;
          const finalDescriptor = saveContactDescriptor(saveType, target);
          const finalPoint = finalDescriptor.point || collisionPoint;
          setBallFrame(finalPoint, ballScaleAt(finalPoint, { saved: true }), .92, 1.08);
          resolve({ point: finalPoint, descriptor: finalDescriptor });
        }
      };
      state.collisionFrame = requestAnimationFrame(frame);
    });
  }

  async function secureCatch(target, descriptor, duration = 520) {
    const leftGlove = keeper.querySelector('.keeper-glove-left');
    const rightGlove = keeper.querySelector('.keeper-glove-right');
    [leftGlove, rightGlove].forEach((glove, index) => glove && animateElement(glove, [
      { transform: getComputedStyle(glove).transform === 'none' ? 'translate(0,0) scale(1.06)' : getComputedStyle(glove).transform },
      { transform: `translate(${index ? -4 : 4}px,2px) rotate(${index ? -7 : 7}deg) scale(1.08)`, offset: .34 },
      { transform: `translate(${index ? -7 : 7}px,5px) rotate(${index ? -11 : 11}deg) scale(1.03)` },
    ], { duration, easing: 'cubic-bezier(.18,.72,.22,1)' }));
    const started = performance.now();
    return new Promise((resolve) => {
      const frame = (now) => {
        const progress = clamp((now - started) / duration, 0, 1);
        const live = saveContactDescriptor('CATCH', target).point || descriptor.point;
        const chest = elementStagePoint(keeper.querySelector('.keeper-shirt'), .5, .66) || live;
        const tuck = progress * progress * (3 - 2 * progress);
        const point = { x: live.x + (chest.x - live.x) * tuck * .68, y: live.y + (chest.y - live.y) * tuck * .68 };
        setBallFrame(point, ballScaleAt(point, { saved: true }) * (1 - .08 * tuck));
        if (progress < 1) state.collisionFrame = requestAnimationFrame(frame);
        else { state.collisionFrame = 0; resolve(); }
      };
      state.collisionFrame = requestAnimationFrame(frame);
    });
  }

  async function animateSavedShot(target, duration, saveType, divePoint = null, shotType = 'driven', { silentKick = false, from = null, hapticEnabled = true } = {}) {
    if(!silentKick)sound('kick');
    const collision=await animateBallToLiveContact(target,Math.max(280,duration*.70),saveType,divePoint,from||ballStart);
    const contact=collision.point;
    showSaveImpact(contact,saveType);
    recoilSavePart(collision.descriptor,saveType,target);
    const impactScale=ballScaleAt(contact,{saved:true});
    animateElement(ball,[
      {transform:ballTransform(impactScale)},
      {transform:ballTransform(impactScale*1.08,impactScale*.82),offset:.48},
      {transform:ballTransform(impactScale*.98)}
    ],{duration:reducedMotion()?55:105,easing:"cubic-bezier(.2,.72,.3,1)"});
    sound(saveType==='CATCH'?'catch':saveType==='LEG SAVE'?'save':'gloves');
    if(hapticEnabled)haptic(saveType==='BLOCKED'||saveType==='LEG SAVE'?[24,24,30]:[16,26,22]);
    await sleep(reducedMotion()?50:105);
    if(saveType==='CATCH')await secureCatch(target,collision.descriptor);
    else await animateDeflection(contact,saveType)?.finished.catch(()=>{});
    stage.classList.remove('contact-armed');
    keeper.querySelectorAll('.active-save-part').forEach(part=>part.classList.remove('active-save-part'));
    return contact;
  }

  function animateDeflection(target, saveType) {
    const rawDiveX=state.userDive?.rawX??.5;
    const direction = target.x < .47 ? -1 : target.x > .53 ? 1 : rawDiveX < .5 ? -1 : 1;
    const point = target;
    const contactScale = ballScaleAt(point, { saved: true });
    if (saveType === "CATCH") {
      if (ballShadow) animateElement(ballShadow, [
        { left: `${point.x * 100}%`, top: `${(point.y + .025) * 100}%`, opacity: .18 },
        { left: `${point.x * 100}%`, top: `${(point.y + .02) * 100}%`, opacity: 0 },
      ], { duration: 360 });
      return animateElement(ball, [
        { left: `${point.x * 100}%`, top: `${point.y * 100}%`, opacity: 1, transform: ballTransform(contactScale) },
        { left: `${point.x * 100}%`, top: `${point.y * 100}%`, opacity: 1, transform: ballTransform(contactScale * .94, contactScale * .88), offset: .35 },
        { left: `${point.x * 100}%`, top: `${point.y * 100}%`, opacity: .94, transform: ballTransform(contactScale * .9) },
      ], { duration: 380, easing: "ease-out" });
    }

    const power=clamp(state.currentShotPower||.84,.68,.98);
    const diveOffset=clamp((rawDiveX-point.x)*.55,-.13,.13);
    const fingertip=saveType==="FINGERTIP SAVE";
    const wide=saveType==="PARRIED WIDE";
    const over=saveType==="PALMED OVER";
    const block=saveType==="BLOCKED";
    const leg=saveType==="LEG SAVE";
    const parry=saveType==="PARRIED";
    let lateral=(wide?.26:fingertip?.18:parry?.15:block?.07:leg?.09:.12)*(0.82+power*.25);
    lateral*=direction;
    lateral+=diveOffset;
    let vertical=over?-.24:fingertip&&point.y<.45?-.14:block?.17:leg?.20:point.y<.4?-.09:.12;
    const endX=clamp(point.x+lateral,.008,.992);
    const endY=clamp(point.y+vertical,.008,.975);
    const loose=block||leg||(parry&&Math.abs(endX-.5)<.26);
    const bounceX=clamp(endX+(loose?-direction*.05:direction*.035),.015,.985);
    const bounceY=clamp(endY+(loose?.10:.035),.02,.985);
    const midScale=ballScaleAt({x:endX,y:endY},{saved:false});
    const endScale=ballScaleAt({x:bounceX,y:bounceY},{saved:false});
    if(loose){
      stage.classList.add("second-ball-live");
      window.setTimeout(()=>stage.classList.remove("second-ball-live"),reducedMotion()?180:720);
    }
    if (ballShadow) animateElement(ballShadow, [
      { left: `${point.x * 100}%`, top: `${(point.y + .025) * 100}%`, opacity: .15, transform: ballTransform(contactScale*.5) },
      { left: `${endX * 100}%`, top: `${(endY + .035) * 100}%`, opacity: .32, transform: ballTransform(midScale*.66), offset:.68 },
      { left: `${bounceX * 100}%`, top: `${(bounceY + .04) * 100}%`, opacity: loose?.40:.18, transform: ballTransform(endScale*.72) },
    ], { duration: loose?610:500, easing:"cubic-bezier(.16,.52,.24,1)" });
    return animateElement(ball, [
      { left: `${point.x * 100}%`, top: `${point.y * 100}%`, transform: ballTransform(contactScale*.96,contactScale*1.04) },
      { left: `${endX * 100}%`, top: `${endY * 100}%`, transform: ballTransform(midScale*.98,midScale*1.02), offset:.68 },
      { left: `${bounceX * 100}%`, top: `${bounceY * 100}%`, transform: ballTransform(endScale) },
    ], { duration: loose?610:500, easing:"cubic-bezier(.12,.5,.3,1)" });
  }

  async function exceptionalSaveReplay(target, saveType, divePoint) {
    if (!["CATCH", "FINGERTIP SAVE", "PALMED OVER", "PARRIED WIDE"].includes(saveType)) return false;

    // A replay must own the keeper and ball animations. Incrementing the sequence
    // invalidates the recovery timer from the live save so it cannot reset the
    // goalkeeper halfway through the replay.
    const replayToken = ++state.sequence;
    if (state.collisionFrame) cancelAnimationFrame(state.collisionFrame);
    state.collisionFrame = 0;
    window.clearTimeout(state.centreHoldTimer);
    state.centreHoldTimer = 0;
    state.centreHoldPoint = null;

    [ball, ballShadow, keeper].forEach((element) => {
      element?.getAnimations().forEach((animation) => {
        try { animation.cancel(); } catch {}
      });
    });
    keeper.querySelectorAll(".keeper-arm,.keeper-lower-arm,.keeper-leg,.keeper-lower-leg,.keeper-body-group,.keeper-head-group").forEach((part) => {
      part.getAnimations().forEach((animation) => {
        try { animation.cancel(); } catch {}
      });
      part.style.transform = "";
    });

    stage.classList.remove("save-celebration");
    stage.classList.add("save-replay", "camera-replay");
    showDecision(saveType === "FINGERTIP SAVE" || saveType === "PALMED OVER" ? "WHAT A SAVE — VERBRUGGEN" : "SLOW REPLAY", "save");
    positionKeeperOnLine();

    const intended = stagePoint(target);
    const start = {
      x: ballStart.x + (intended.x - ballStart.x) * .30,
      y: ballStart.y + (intended.y - ballStart.y) * .30,
    };
    setBallFrame(start, ballScaleAt(start, { saved: false }));
    if (ballShadow) {
      ballShadow.style.left = `${start.x * 100}%`;
      ballShadow.style.top = `${Math.min(.96, start.y + .03) * 100}%`;
      ballShadow.style.opacity = ".35";
      ballShadow.style.transform = ballTransform(.55);
    }

    await sleep(reducedMotion() ? 70 : 180);
    if (replayToken !== state.sequence) return false;

    const replayDuration = reducedMotion() ? 420 : 1080;
    animateKeeperDive(divePoint || target, replayDuration, true);
    await animateSavedShot(target, replayDuration, saveType, divePoint, "driven", {
      silentKick: true,
      from: start,
      hapticEnabled: false,
    });
    await sleep(reducedMotion() ? 90 : 260);

    // Invalidate the replay dive's scheduled recovery before restoring the result.
    if (replayToken === state.sequence) state.sequence += 1;
    stage.classList.remove("save-replay", "camera-replay");
    showDecision(saveType, "save");
    return true;
  }

  function diveZone(point) {
    if (point.x >= 0.38 && point.x <= 0.62) return "centre";
    const side = point.x < 0.5 ? "left" : "right";
    return `${point.y < 0.48 ? "high" : "low"}-${side}`;
  }

  function animateKeeperBlock(point, duration = 760) {
    positionKeeperOnLine(true);
    keeper.style.transition = "none";
    const targetHigh = point.y < .43;
    const targetLow = point.y > .66;
    const sideBias = clamp((point.x - .5) * 8, -3, 3);
    const leftArm = keeper.querySelector(".keeper-arm-left");
    const rightArm = keeper.querySelector(".keeper-arm-right");
    const leftLowerArm = keeper.querySelector(".keeper-lower-arm-left");
    const rightLowerArm = keeper.querySelector(".keeper-lower-arm-right");
    const leftLeg = keeper.querySelector(".keeper-leg-left");
    const rightLeg = keeper.querySelector(".keeper-leg-right");
    const leftLowerLeg = keeper.querySelector(".keeper-lower-leg-left");
    const rightLowerLeg = keeper.querySelector(".keeper-lower-leg-right");
    const body = keeper.querySelector(".keeper-body-group");
    const total = Math.max(620, duration);
    const armAngle = targetHigh ? 74 : targetLow ? 28 : 48;
    [leftArm, rightArm].forEach((arm, index) => arm && animateElement(arm, [
      { transform: "rotate(0deg)" },
      { transform: `rotate(${index ? armAngle : -armAngle}deg)`, offset: .48 },
      { transform: `rotate(${index ? armAngle * .82 : -armAngle * .82}deg)` },
    ], { duration: total, easing: "cubic-bezier(.18,.64,.2,1)" }));
    [leftLowerArm, rightLowerArm].forEach((arm, index) => arm && animateElement(arm, [
      { transform: "rotate(0deg)" },
      { transform: `rotate(${index ? 13 : -13}deg)`, offset: .55 },
      { transform: `rotate(${index ? 8 : -8}deg)` },
    ], { duration: total }));
    [leftLeg, rightLeg].forEach((leg, index) => leg && animateElement(leg, [
      { transform: "rotate(0deg) translateY(0)" },
      { transform: `rotate(${index ? -12 : 12}deg) translateY(${targetLow ? 5 : 2}px)`, offset: .48 },
      { transform: `rotate(${index ? -8 : 8}deg) translateY(${targetLow ? 4 : 1}px)` },
    ], { duration: total }));
    [leftLowerLeg, rightLowerLeg].forEach((leg, index) => leg && animateElement(leg, [
      { transform: "rotate(0deg)" },
      { transform: `rotate(${index ? 18 : -18}deg)`, offset: .5 },
      { transform: `rotate(${index ? 11 : -11}deg)` },
    ], { duration: total }));
    if (body) animateElement(body, [
      { transform: "translate(0,0) rotate(0deg) scale(1)" },
      { transform: `translate(${sideBias}px,${targetLow ? 7 : targetHigh ? -7 : 1}px) rotate(${sideBias * .22}deg) scale(1,.97)`, offset: .5 },
      { transform: `translate(${sideBias * .7}px,${targetLow ? 5 : targetHigh ? -5 : 0}px) rotate(${sideBias * .16}deg) scale(1,.985)` },
    ], { duration: total });
    return animateElement(keeper, [
      { transform: "translateX(-50%) translateY(0) scale(1)" },
      { transform: `translateX(-50%) translate(${sideBias}px,${targetLow ? 5 : targetHigh ? -8 : 0}px) scale(1)`, offset: .5 },
      { transform: `translateX(-50%) translate(${sideBias * .7}px,${targetLow ? 3 : targetHigh ? -5 : 0}px) scale(1)` },
    ], { duration: total, easing: "cubic-bezier(.16,.62,.2,1)" });
  }

  function animateKeeperDive(point, duration = 840, saved = false) {
    const direction = point.x < .41 ? -1 : point.x > .59 ? 1 : 0;
    if (!direction) return animateKeeperBlock(point, duration);
    positionKeeperOnLine(true);
    keeper.style.transition = "none";

    const stageWidth = stage.clientWidth;
    const stageHeight = stage.clientHeight;
    const { width: keeperWidth, height: keeperHeight } = keeperDimensions();
    const baseTop = parseFloat(keeper.style.top) || 0;
    const target = stagePoint(point);
    const targetX = target.x * stageWidth;
    const targetY = target.y * stageHeight;
    const wide = Math.abs(point.x - .5) > .24;
    const extreme = Math.abs(point.x - .5) > .36;
    const high = point.y < .43;
    const low = point.y > .64;

    // Aim the leading glove at the chosen point, then let the body follow it.
    const gloveXRatio = direction < 0 ? 31 / 180 : 149 / 180;
    const gloveYRatio = 124 / 250;
    const baseCentreX = stageWidth * (Number.parseFloat(keeper.style.left) || 50) / 100;
    const baseGloveX = baseCentreX + (gloveXRatio - .5) * keeperWidth;
    const baseGloveY = baseTop + gloveYRatio * keeperHeight;
    const goalLeft = goalBox.left * stageWidth;
    const goalRight = (goalBox.left + goalBox.width) * stageWidth;
    const bodyMargin = keeperWidth * .43;
    const minDx = goalLeft + bodyMargin - baseCentreX;
    const maxDx = goalRight - bodyMargin - baseCentreX;

    let dx = (targetX - baseGloveX) * 1.05;
    let dy = (targetY - baseGloveY) * .86;
    dx = clamp(dx, minDx, maxDx);
    dy = clamp(dy, -keeperHeight * .54, keeperHeight * .18);
    if (high) dy = Math.max(dy - keeperHeight * .035, -keeperHeight * .56);

    const leftArm = keeper.querySelector(".keeper-arm-left");
    const rightArm = keeper.querySelector(".keeper-arm-right");
    const leftLowerArm = keeper.querySelector(".keeper-lower-arm-left");
    const rightLowerArm = keeper.querySelector(".keeper-lower-arm-right");
    const leftLeg = keeper.querySelector(".keeper-leg-left");
    const rightLeg = keeper.querySelector(".keeper-leg-right");
    const leftLowerLeg = keeper.querySelector(".keeper-lower-leg-left");
    const rightLowerLeg = keeper.querySelector(".keeper-lower-leg-right");
    const body = keeper.querySelector(".keeper-body-group");
    const head = keeper.querySelector(".keeper-head-group");

    const leadingArm = direction < 0 ? leftArm : rightArm;
    const trailingArm = direction < 0 ? rightArm : leftArm;
    const leadingLowerArm = direction < 0 ? leftLowerArm : rightLowerArm;
    const trailingLowerArm = direction < 0 ? rightLowerArm : leftLowerArm;
    const pushLeg = direction < 0 ? rightLeg : leftLeg;
    const trailLeg = direction < 0 ? leftLeg : rightLeg;
    const pushLowerLeg = direction < 0 ? rightLowerLeg : leftLowerLeg;
    const trailLowerLeg = direction < 0 ? leftLowerLeg : rightLowerLeg;

    const leadAngle = direction < 0 ? -126 : 126;
    const trailAngle = direction < 0 ? -72 : 72;
    const bodyRotation = direction * (low ? 49 : high ? 43 : 47);
    const counterLoad = direction * -1;
    const launchLift = high ? -keeperHeight * .035 : low ? keeperHeight * .015 : -keeperHeight * .012;
    const landingY = clamp(dy + (low ? keeperHeight * .14 : keeperHeight * .085), -keeperHeight * .5, keeperHeight * .24);
    const reachEffort = clamp(Math.hypot(dx / Math.max(1, keeperWidth), dy / Math.max(1, keeperHeight)), .35, 2.2);
    const effortDuration = 650 + reachEffort * 112 + (high ? 35 : 0) + (low ? -25 : 0);
    const totalDuration = Math.max(duration, Math.round(effortDuration), extreme ? 875 : wide ? 805 : 725);
    const contactOffset = clamp((duration - 80) / totalDuration, .73, .91);

    // Push leg: compress first, then extend sharply through the ground.
    if (pushLeg) animateElement(pushLeg, [
      { transform: "rotate(0deg) translateY(0)" },
      { transform: `rotate(${direction * -15}deg) translateY(5px)`, offset: .13 },
      { transform: `rotate(${direction * -5}deg) translateY(3px)`, offset: .22 },
      { transform: `rotate(${direction * 20}deg) translateY(0)`, offset: .39 },
      { transform: `rotate(${direction * 30}deg) translateY(-2px)`, offset: .68 },
      { transform: `rotate(${direction * 22}deg)` },
    ], { duration: totalDuration, easing: "cubic-bezier(.14,.7,.18,1)" });

    if (pushLowerLeg) animateElement(pushLowerLeg, [
      { transform: "rotate(0deg)" },
      { transform: `rotate(${direction * -28}deg)`, offset: .13 },
      { transform: `rotate(${direction * -18}deg)`, offset: .22 },
      { transform: `rotate(${direction * 10}deg)`, offset: .42 },
      { transform: `rotate(${direction * 20}deg)`, offset: .72 },
      { transform: `rotate(${direction * 14}deg)` },
    ], { duration: totalDuration, easing: "cubic-bezier(.2,.62,.2,1)" });

    // Trail leg hangs back in flight instead of rotating in lockstep with the torso.
    if (trailLeg) animateElement(trailLeg, [
      { transform: "rotate(0deg) translateY(0)" },
      { transform: `rotate(${direction * 7}deg) translateY(2px)`, offset: .16 },
      { transform: `rotate(${direction * -10}deg) translateY(0)`, offset: .4 },
      { transform: `rotate(${direction * -34}deg) translateY(1px)`, offset: .72 },
      { transform: `rotate(${direction * -27}deg) translateY(3px)` },
    ], { duration: totalDuration, easing: "cubic-bezier(.16,.62,.2,1)" });

    if (trailLowerLeg) animateElement(trailLowerLeg, [
      { transform: "rotate(0deg)" },
      { transform: `rotate(${direction * 8}deg)`, offset: .24 },
      { transform: `rotate(${direction * 20}deg)`, offset: .5 },
      { transform: `rotate(${direction * 29}deg)`, offset: .75 },
      { transform: `rotate(${direction * 22}deg)` },
    ], { duration: totalDuration });

    // Near hand leads the dive. The elbow opens progressively rather than snapping straight.
    if (leadingArm) animateElement(leadingArm, [
      { transform: "rotate(0deg)" },
      { transform: `rotate(${leadAngle * .12}deg)`, offset: .16 },
      { transform: `rotate(${leadAngle * .42}deg)`, offset: .34 },
      { transform: `rotate(${leadAngle * .78}deg)`, offset: .58 },
      { transform: `rotate(${leadAngle}deg)`, offset: .82 },
      { transform: `rotate(${leadAngle * .98}deg)` },
    ], { duration: totalDuration, easing: "cubic-bezier(.12,.7,.16,1)" });

    if (leadingLowerArm) animateElement(leadingLowerArm, [
      { transform: "rotate(0deg)" },
      { transform: `rotate(${direction * 17}deg)`, offset: .22 },
      { transform: `rotate(${direction * 10}deg)`, offset: .48 },
      { transform: `rotate(${direction * 3}deg)`, offset: .78 },
      { transform: "rotate(0deg)" },
    ], { duration: totalDuration, easing: "cubic-bezier(.18,.7,.2,1)" });

    // Far hand follows for balance and, on catches, support.
    if (trailingArm) animateElement(trailingArm, [
      { transform: "rotate(0deg)" },
      { transform: `rotate(${trailAngle * .12}deg)`, offset: .25 },
      { transform: `rotate(${trailAngle * .44}deg)`, offset: .48 },
      { transform: `rotate(${trailAngle * .82}deg)`, offset: .74 },
      { transform: `rotate(${trailAngle}deg)` },
    ], { duration: totalDuration, easing: "cubic-bezier(.16,.64,.2,1)" });

    if (trailingLowerArm) animateElement(trailingLowerArm, [
      { transform: "rotate(0deg)" },
      { transform: `rotate(${direction * -5}deg)`, offset: .4 },
      { transform: `rotate(${direction * -11}deg)`, offset: .68 },
      { transform: `rotate(${direction * -5}deg)` },
    ], { duration: totalDuration });

    // Torso loads against the dive, then the shoulder leads while hips lag slightly.
    if (body) animateElement(body, [
      { transform: "translate(0,0) rotate(0deg) scale(1)" },
      { transform: `translate(${counterLoad * 2.5}px,4px) rotate(${counterLoad * 2}deg) scale(1,.95)`, offset: .13 },
      { transform: `translate(${direction * 1}px,1px) rotate(${direction * 2}deg) scale(1.01,.99)`, offset: .27 },
      { transform: `translate(${direction * 4}px,-2px) rotate(${direction * 8}deg) scale(1.025,1)`, offset: .54 },
      { transform: `translate(${direction * 5}px,-1px) rotate(${direction * 11}deg) scale(1.02,.995)`, offset: .8 },
      { transform: `translate(${direction * 4}px,4px) rotate(${direction * 9}deg) scale(1,.97)` },
    ], { duration: totalDuration, easing: "cubic-bezier(.14,.66,.18,1)" });

    // Keep the eyes closer to level than the body: goalkeepers track the ball in flight.
    if (head) animateElement(head, [
      { transform: "rotate(0deg)" },
      { transform: `rotate(${direction * 2}deg)`, offset: .2 },
      { transform: `rotate(${direction * -4}deg)`, offset: .48 },
      { transform: `rotate(${direction * -10}deg)`, offset: .82 },
      { transform: `rotate(${direction * -8}deg)` },
    ], { duration: totalDuration, easing: "ease-out" });

    const diveSequence = state.sequence;
    const diveAnimation = animateElement(keeper, [
      // Set/load: a tiny movement away from the dive stores force in the outside leg.
      { transform: "translateX(-50%) translate(0,0) rotate(0deg) scale(1)" },
      { transform: `translateX(-50%) translate(${counterLoad * 2.5}px,4px) rotate(${counterLoad * 1.2}deg) scale(1,.965)`, offset: .12 },
      // Push-off: lateral acceleration begins before the keeper leaves the line.
      { transform: `translateX(-50%) translate(${dx * .15}px,${dy * .07 + launchLift}px) rotate(${bodyRotation * .11}deg) scale(1.005,.99)`, offset: .22 },
      { transform: `translateX(-50%) translate(${dx * .41}px,${dy * .30 + launchLift}px) rotate(${bodyRotation * .30}deg) scale(1.015)`, offset: .42 },
      // Accelerate through the dive, with the glove reaching just before contact.
      { transform: `translateX(-50%) translate(${dx * .72}px,${dy * .65}px) rotate(${bodyRotation * .65}deg) scale(1.02)`, offset: Math.max(.57, contactOffset - .19) },
      { transform: `translateX(-50%) translate(${dx}px,${dy}px) rotate(${bodyRotation}deg) scale(1.012)`, offset: contactOffset },
      // The outside shoulder absorbs the landing rather than snapping to standing.
      { transform: `translateX(-50%) translate(${dx * .99}px,${landingY}px) rotate(${bodyRotation * 1.02}deg) scale(1,.975)` },
    ], { duration: totalDuration, easing: "cubic-bezier(.12,.68,.16,1)" });

    recoverKeeperAfterDive(diveSequence, saved);
    return diveAnimation;
  }

  function recoverKeeperAfterDive(token, saved = false) {
    window.setTimeout(() => {
      if (token !== state.sequence || state.finished || ["albion-prep", "palace-ready", "palace-prep"].includes(state.phase)) return;
      if (state.pendingDive && ["palace-prewhistle", "palace-run"].includes(state.phase)) return;
      const currentTransform = getComputedStyle(keeper).transform;
      const recovery = animateElement(keeper, [
        { transform: currentTransform && currentTransform !== "none" ? currentTransform : "translateX(-50%) translateY(0) rotate(0deg) scale(1)" },
        // Absorb the landing before rolling the hips back under the shoulders.
        { transform: "translateX(-50%) translateY(7px) rotate(0deg) scale(1,.965)", offset: .34 },
        { transform: "translateX(-50%) translateY(4px) rotate(0deg) scale(.995,.985)", offset: .58 },
        // Small rise into the ready stance rather than snapping upright.
        { transform: "translateX(-50%) translateY(-2px) rotate(0deg) scale(1.005,1)", offset: .82 },
        { transform: "translateX(-50%) translateY(0) rotate(0deg) scale(1)" },
      ], { duration: reducedMotion() ? 130 : saved ? 560 : 700, easing: "cubic-bezier(.2,.58,.24,1)" });
      recovery?.finished.then(() => { if (token === state.sequence) positionKeeperOnLine(); }).catch(() => {});
    }, reducedMotion() ? 140 : saved ? 1060 : 1220);
  }

  function assistedDivePoint(point){
    const target=state.palaceTarget;if(!target)return{...point};
    const settings=config(),pointSide=point.x<.4?-1:point.x>.6?1:0,targetSide=target.x<.4?-1:target.x>.6?1:0;
    if(pointSide!==targetSide)return{...point};
    const a=settings.diveAssist;
    return{x:clamp(point.x+(target.x-point.x)*a,.015,.985),y:clamp(point.y+(target.y-point.y)*a*.45,.02,.98)};
  }

  function netReaction(target, strength = 1) {
    goalMouth.classList.remove("net-hit", "net-hit-left", "net-hit-right", "net-hit-high", "net-hit-low", "net-hit-centre");
    goalMouth.style.setProperty("--hit-x", `${clamp(target.x, 0, 1) * 100}%`);
    goalMouth.style.setProperty("--hit-y", `${clamp(target.y, 0, 1) * 100}%`);
    void goalMouth.offsetWidth;
    goalMouth.classList.add("net-hit");
    if (target.x < .32) goalMouth.classList.add("net-hit-left");
    else if (target.x > .68) goalMouth.classList.add("net-hit-right");
    else goalMouth.classList.add("net-hit-centre");
    if (target.y < .34) goalMouth.classList.add("net-hit-high");
    if (target.y > .7) goalMouth.classList.add("net-hit-low");
    window.setTimeout(() => goalMouth.classList.remove("net-hit", "net-hit-left", "net-hit-right", "net-hit-high", "net-hit-low", "net-hit-centre"), reducedMotion() ? 220 : 620 * strength);
  }

  function frameReaction(target) {
    const part = target.y < 0 ? goalMouth.querySelector(".goal-crossbar") : target.x < 0 ? goalMouth.querySelector(".left-post") : goalMouth.querySelector(".right-post");
    if (!part) return;
    animateElement(part, [
      { transform: "translate(0,0)" },
      { transform: target.y < 0 ? "translateY(-2px)" : `translateX(${target.x < 0 ? -2 : 2}px)`, offset: .4 },
      { transform: "translate(0,0)" },
    ], { duration: 270, easing: "ease-in-out" });
  }

  async function animateWoodworkRebound(target) {
    const point = stagePoint(target);
    const crossbar = target.y < 0;
    const leftPost = target.x < 0;
    const insidePost = !crossbar && Math.abs(target.x) < .03 || target.x > 1 && target.x < 1.03;
    const end = crossbar
      ? { x: clamp(point.x + (point.x < .5 ? .08 : -.08), .08, .92), y: clamp(point.y + .22, .16, .86) }
      : { x: clamp(point.x + (leftPost ? (insidePost ? .2 : -.15) : (insidePost ? -.2 : .15)), .02, .98), y: clamp(point.y + .12, .12, .92) };
    const startScale = ballScaleAt(point, { miss: true });
    const endScale = ballScaleAt(end);
    stage.classList.add("frame-impact");
    haptic(28);
    if (ballShadow) animateElement(ballShadow, [
      { left: `${point.x * 100}%`, top: `${(point.y + .025) * 100}%`, opacity: .12, transform: ballTransform(startScale * .45) },
      { left: `${end.x * 100}%`, top: `${(end.y + .035) * 100}%`, opacity: .34, transform: ballTransform(endScale * .7) },
    ], { duration: 460 });
    const animation = animateElement(ball, [
      { left: `${point.x * 100}%`, top: `${point.y * 100}%`, transform: ballTransform(startScale * .96, startScale * 1.04) },
      { left: `${end.x * 100}%`, top: `${end.y * 100}%`, transform: ballTransform(endScale) },
    ], { duration: 460, easing: "cubic-bezier(.12,.52,.28,1)" });
    await animation?.finished.catch(() => {});
    window.setTimeout(() => stage.classList.remove("frame-impact"), 180);
  }

  async function animateBallPlacement(side, token) {
    const kickIndex = side === "albion" ? state.albionKicks : state.palaceKicks;
    const routineIndex = (kickIndex + (side === "palace" ? 2 : 0)) % 5;
    const dramatic = kickIndex === 0 || (state.albionKicks >= 5 && state.palaceKicks >= 5);
    const pace = ceremonyPace();
    const duration = reducedMotion() ? 190 : Math.round((dramatic ? 2850 : 2500 + routineIndex * 70) * pace);
    const settlePause = reducedMotion() ? 30 : Math.round(520 * pace);
    stage.classList.add("placing-ball", `placement-${routineIndex + 1}`);
    const root = taker.querySelector(".taker-root");
    const leftArm = taker.querySelector(".taker-arm-left");
    const rightArm = taker.querySelector(".taker-arm-right");
    const leftLeg = taker.querySelector(".taker-leg-left");
    const rightLeg = taker.querySelector(".taker-leg-right");
    const leftLowerArm = taker.querySelector(".taker-lower-arm-left");
    const rightLowerArm = taker.querySelector(".taker-lower-arm-right");
    const leftLowerLeg = taker.querySelector(".taker-lower-leg-left");
    const rightLowerLeg = taker.querySelector(".taker-lower-leg-right");
    const sideBias = routineIndex === 1 ? -2.5 : routineIndex === 3 ? 2.5 : 0;
    const carryX = 55.5 + sideBias;
    const carryY = routineIndex === 2 ? 55.5 : 57.5;
    const pickupX = 57.5 + sideBias;
    const pickupY = 75.5;
    taker.style.left = `${56.5 + sideBias}%`;
    taker.style.top = mobilePenaltyLayout() ? "60%" : "49%";
    ball.style.left = `${pickupX}%`;
    ball.style.top = `${pickupY}%`;
    ball.style.transform = "translate(-50%,-50%) scale(.96)";
    if (ballShadow) { ballShadow.style.left = `${pickupX}%`; ballShadow.style.top = `${pickupY + 1.2}%`; ballShadow.style.opacity = ".52"; }

    const bendDepth = routineIndex === 4 ? 15 : routineIndex === 1 ? 10 : 12;
    animateElement(taker, [
      { transform: "translate(-50%,12px) scale(.95)" },
      { transform: "translate(-50%,4px) scale(.975)", offset: .22 },
      { transform: `translate(-50%,${bendDepth}px) scale(.98)`, offset: .5 },
      { transform: "translate(-50%,4px) scale(.988)", offset: .76 },
      { transform: `translate(calc(-50% + ${routineIndex === 3 ? -4 : 0}px),0) scale(.99)` },
    ], { duration, easing: "cubic-bezier(.18,.58,.2,1)" });
    if (root) animateElement(root, [
      { transform: "rotate(0deg) translateY(0) scaleY(1)" },
      { transform: `rotate(${routineIndex % 2 ? -3 : 3}deg) translateY(3px) scaleY(.93)`, offset: .32 },
      { transform: `rotate(${routineIndex % 2 ? -6 : 6}deg) translateY(${bendDepth}px) scaleY(.9)`, offset: .53 },
      { transform: `rotate(${routineIndex % 2 ? -2 : 2}deg) translateY(3px) scaleY(.96)`, offset: .76 },
      { transform: "rotate(0deg) translateY(0) scaleY(1)" },
    ], { duration, easing: "cubic-bezier(.2,.55,.22,1)" });
    [leftArm, rightArm].forEach((arm, index) => arm && animateElement(arm, [
      { transform: "rotate(0deg)" },
      { transform: `rotate(${index ? 30 : -30}deg)`, offset: .3 },
      { transform: `rotate(${index ? 58 + routineIndex * 1.5 : -58 - routineIndex * 1.5}deg)`, offset: .56 },
      { transform: `rotate(${index ? 24 : -24}deg)`, offset: .76 },
      { transform: "rotate(0deg)" },
    ], { duration }));
    [leftLowerArm, rightLowerArm].forEach((arm, index) => arm && animateElement(arm, [
      { transform: "rotate(0deg)" },
      { transform: `rotate(${index ? 24 : -24}deg)`, offset: .42 },
      { transform: `rotate(${index ? 38 : -38}deg)`, offset: .56 },
      { transform: `rotate(${index ? 14 : -14}deg)`, offset: .75 },
      { transform: "rotate(0deg)" },
    ], { duration }));
    if (leftLeg) animateElement(leftLeg, [
      { transform: "rotate(0deg)" }, { transform: `rotate(${routineIndex % 2 ? 7 : 11}deg)`, offset: .52 }, { transform: "rotate(0deg)" },
    ], { duration });
    if (rightLeg) animateElement(rightLeg, [
      { transform: "rotate(0deg)" }, { transform: `rotate(${routineIndex % 2 ? -12 : -7}deg)`, offset: .52 }, { transform: "rotate(0deg)" },
    ], { duration });
    [leftLowerLeg, rightLowerLeg].forEach((leg, index) => leg && animateElement(leg, [
      { transform: "rotate(0deg)" },
      { transform: `rotate(${index ? -17 : 17}deg)`, offset: .48 },
      { transform: `rotate(${index ? -22 : 22}deg)`, offset: .58 },
      { transform: "rotate(0deg)" },
    ], { duration }));

    const settleRotation = [36, 70, -22, 95, 52][routineIndex];
    const adjustX = [50, 49.7, 50.3, 50, 50.15][routineIndex];
    const adjustY = [77, 76.8, 77.1, 77, 76.9][routineIndex];
    animateElement(ball, [
      { left: `${pickupX}%`, top: `${pickupY}%`, transform: "translate(-50%,-50%) scale(.96) rotate(0deg)" },
      { left: `${pickupX}%`, top: `${pickupY - 1.2}%`, transform: "translate(-50%,-50%) scale(.94) rotate(8deg)", offset: .11 },
      { left: `${carryX}%`, top: `${carryY}%`, transform: "translate(-50%,-50%) scale(.72) rotate(18deg)", offset: .27 },
      { left: `${53 + sideBias * .3}%`, top: "66%", transform: `translate(-50%,-50%) scale(.84) rotate(${settleRotation * .35}deg)`, offset: .48 },
      { left: `${adjustX}%`, top: `${adjustY}%`, transform: `translate(-50%,-50%) scale(1) rotate(${settleRotation}deg)`, offset: .68 },
      { left: `${routineIndex === 1 ? 50.35 : routineIndex === 3 ? 49.75 : 50}%`, top: "77%", transform: `translate(-50%,-50%) scale(${routineIndex === 4 ? .985 : 1}) rotate(${settleRotation + (routineIndex === 1 ? 26 : routineIndex === 3 ? -18 : 6)}deg)`, offset: .82 },
      { left: `${ballStart.x * 100}%`, top: `${ballStart.y * 100}%`, transform: `translate(-50%,-50%) scale(1) rotate(${settleRotation + 8}deg)` },
    ], { duration, easing: "cubic-bezier(.18,.58,.22,1)" });
    if (ballShadow) animateElement(ballShadow, [
      { left: `${pickupX}%`, top: `${pickupY + 1.2}%`, opacity: .52, transform: "translate(-50%,-50%) scale(.85)" },
      { left: `${carryX}%`, top: "70%", opacity: .12, transform: "translate(-50%,-50%) scale(.44)", offset: .27 },
      { left: `${ballStart.x * 100}%`, top: `${(ballStart.y + .012) * 100}%`, opacity: .7, transform: "translate(-50%,-50%) scale(1)" },
    ], { duration });
    await sleep(duration);
    if (token !== state.sequence) return false;

    // Commit the ball to the spot before the player retreats. This prevents the
    // completed placement animation from being disturbed by the next sequence.
    ball.style.left = `${ballStart.x * 100}%`;
    ball.style.top = `${ballStart.y * 100}%`;
    ball.style.transform = `translate(-50%,-50%) scale(1) rotate(${settleRotation + 8}deg)`;
    ball.getAnimations().forEach((animation) => animation.cancel());
    if (ballShadow) {
      ballShadow.style.left = `${ballStart.x * 100}%`;
      ballShadow.style.top = `${(ballStart.y + .012) * 100}%`;
      ballShadow.style.opacity = ".7";
      ballShadow.style.transform = "translate(-50%,-50%) scale(1)";
      ballShadow.getAnimations().forEach((animation) => animation.cancel());
    }
    taker.getAnimations({ subtree: true }).forEach((animation) => animation.cancel());
    taker.querySelectorAll(".taker-root,.taker-arm,.taker-lower-arm,.taker-leg,.taker-lower-leg").forEach((part) => { part.style.transform = ""; });
    stage.classList.remove("placing-ball", "placement-1", "placement-2", "placement-3", "placement-4", "placement-5");

    if (mobilePenaltyLayout()) {
      const retreatDuration = reducedMotion() ? 120 : Math.round(900 * ceremonyPace());
      const readyTop = mobileReadyTopPx(state.pendingRunProfile, state.pendingRunStyle);
      const currentTop = stage.clientHeight * .60;
      stage.classList.add("taker-retreating");
      const readyLeft = mobileReadyLeftPercent(state.pendingRunProfile);
      setStatus("The taker steps back", "He settles clearly behind the ball before beginning the run-up.");
      const retreat = animateElement(taker, [
        { left: `${56.5 + sideBias}%`, top: `${currentTop}px`, transform: "translate(-50%,0) scale(.99)" },
        { left: `${53.5 + sideBias * .35}%`, top: `${currentTop + (readyTop-currentTop) * .34}px`, transform: "translate(-50%,2px) scale(.985)", offset: .32 },
        { left: `${readyLeft + .7}%`, top: `${currentTop + (readyTop-currentTop) * .72}px`, transform: "translate(-50%,0) scale(.98)", offset: .68 },
        { left: `${readyLeft}%`, top: `${readyTop}px`, transform: "translate(-50%,0) scale(1)" },
      ], { duration: retreatDuration, easing: "cubic-bezier(.25,.5,.22,1)" });
      if (leftLeg) animateElement(leftLeg, [
        { transform:"rotate(0deg)" }, { transform:"rotate(-10deg)", offset:.28 }, { transform:"rotate(9deg)", offset:.58 }, { transform:"rotate(0deg)" },
      ], { duration: retreatDuration });
      if (rightLeg) animateElement(rightLeg, [
        { transform:"rotate(0deg)" }, { transform:"rotate(10deg)", offset:.28 }, { transform:"rotate(-9deg)", offset:.58 }, { transform:"rotate(0deg)" },
      ], { duration: retreatDuration });
      await retreat?.finished.catch(() => {});
      if (token !== state.sequence) return false;
      taker.getAnimations({ subtree: true }).forEach((animation) => animation.cancel());
      taker.querySelectorAll(".taker-root,.taker-arm,.taker-lower-arm,.taker-leg,.taker-lower-leg").forEach((part) => { part.style.transform = ""; });
      setTakerReadyPosition(state.pendingRunProfile, state.pendingRunStyle);
      stage.classList.remove("taker-retreating");
      await sleep(settlePause);
    } else {
      setTakerReadyPosition(state.pendingRunProfile, state.pendingRunStyle);
      await sleep(settlePause);
    }
    return true;
  }

  function takerReaction(scored, side = "albion") {
    const leftArm = taker.querySelector(".taker-arm-left");
    const rightArm = taker.querySelector(".taker-arm-right");
    const leftLowerArm = taker.querySelector(".taker-lower-arm-left");
    const rightLowerArm = taker.querySelector(".taker-lower-arm-right");
    const leftLeg = taker.querySelector(".taker-leg-left");
    const rightLeg = taker.querySelector(".taker-leg-right");
    const root = taker.querySelector(".taker-root");
    const direction = side === "albion" ? -1 : 1;
    const duration = reducedMotion() ? 170 : 1080;
    if (scored) {
      stage.classList.add("goal-celebration");
      if (root) animateElement(root, [
        { transform: "rotate(0deg)" },
        { transform: `rotate(${direction * 5}deg)`, offset: .42 },
        { transform: `rotate(${direction * 11}deg)` },
      ], { duration });
      if (leftArm) animateElement(leftArm, [{ transform: "rotate(0deg)" }, { transform: "rotate(-42deg)", offset: .45 }, { transform: "rotate(-56deg)" }], { duration });
      if (rightArm) animateElement(rightArm, [{ transform: "rotate(0deg)" }, { transform: "rotate(42deg)", offset: .45 }, { transform: "rotate(56deg)" }], { duration });
      [leftLowerArm, rightLowerArm].forEach((arm, index) => arm && animateElement(arm, [
        { transform: "rotate(0deg)" }, { transform: `rotate(${index ? 10 : -10}deg)`, offset: .58 }, { transform: `rotate(${index ? 6 : -6}deg)` },
      ], { duration }));
      [leftLeg, rightLeg].forEach((leg, index) => leg && animateElement(leg, [
        { transform: "rotate(0deg)" }, { transform: `rotate(${index ? -8 : 8}deg)`, offset: .58 }, { transform: `rotate(${index ? 5 : -5}deg)` },
      ], { duration }));
      animateElement(taker, [
        { transform: taker.style.transform || "translate(-50%,0)" },
        { transform: `translate(calc(-50% + ${direction * 18}px),-13px) scale(.995)`, offset: .42 },
        { transform: `translate(calc(-50% + ${direction * 48}px),-8px) scale(.975)` },
      ], { duration, easing: "cubic-bezier(.2,.6,.24,1)" });
    } else {
      if (leftArm) animateElement(leftArm,[{transform:"rotate(0deg)"},{transform:"rotate(-48deg)",offset:.7},{transform:"rotate(-40deg)"}],{duration});
      if (rightArm) animateElement(rightArm,[{transform:"rotate(0deg)"},{transform:"rotate(48deg)",offset:.7},{transform:"rotate(40deg)"}],{duration});
      if (root) animateElement(root,[{transform:"rotate(0deg)"},{transform:`rotate(${direction * 4}deg)`,offset:.65},{transform:`rotate(${direction * 2}deg)`}],{duration});
      animateElement(taker,[{transform:taker.style.transform||"translate(-50%,0)"},{transform:"translate(-50%,-18px) scale(.975)",offset:.7},{transform:"translate(-50%,-15px) scale(.97)"}],{duration});
    }
  }

  function keeperCelebration() {
    stage.classList.add("save-celebration");
    const leftArm = keeper.querySelector(".keeper-arm-left");
    const rightArm = keeper.querySelector(".keeper-arm-right");
    window.setTimeout(() => {
      positionKeeperOnLine();
      animateElement(keeper, [
        { transform: "translateX(-50%) translateY(8px) scale(.98)" },
        { transform: "translateX(-50%) translateY(-10px) scale(1.02)" },
        { transform: "translateX(-50%) translateY(0) scale(1)" },
      ], { duration: reducedMotion() ? 150 : 620 });
      if (leftArm) animateElement(leftArm, [{ transform: "rotate(-50deg)" }, { transform: "rotate(-115deg)" }, { transform: "rotate(-82deg)" }], { duration: reducedMotion() ? 150 : 620 });
      if (rightArm) animateElement(rightArm, [{ transform: "rotate(50deg)" }, { transform: "rotate(115deg)" }, { transform: "rotate(82deg)" }], { duration: reducedMotion() ? 150 : 620 });
    }, reducedMotion() ? 80 : 260);
  }

  function victoryCelebration(albionWon) {
    stage.classList.add(albionWon ? "shootout-win-albion" : "shootout-win-palace");
    sound("finalWhistle");
    if (albionWon) {
      if (celebrationPlayers) celebrationPlayers.hidden = false;
      if (confetti && !reducedMotion()) confetti.hidden = false;
      sound("win");
      playAlbionChant(true);
      window.setTimeout(() => { if (confetti) confetti.hidden = true; }, 2300);
    } else {
      sound("palaceCheer");
    }
  }

  async function keeperBarTouchRoutine(kind, token) {
    positionKeeperOnLine();
    const useLeft = keeperRoutineIndex++ % 2 === 1;
    const body = keeper.querySelector(".keeper-body-group");
    const leftArm = keeper.querySelector(".keeper-arm-left");
    const rightArm = keeper.querySelector(".keeper-arm-right");
    const leftLowerArm = keeper.querySelector(".keeper-lower-arm-left");
    const rightLowerArm = keeper.querySelector(".keeper-lower-arm-right");
    const leftLeg = keeper.querySelector(".keeper-leg-left");
    const rightLeg = keeper.querySelector(".keeper-leg-right");
    const leftLowerLeg = keeper.querySelector(".keeper-lower-leg-left");
    const rightLowerLeg = keeper.querySelector(".keeper-lower-leg-right");
    const arm = useLeft ? leftArm : rightArm;
    const lowerArm = useLeft ? leftLowerArm : rightLowerArm;
    const bar = goalMouth.querySelector(".goal-crossbar");
    const glove = arm?.querySelector(".keeper-glove");
    const barRect = bar?.getBoundingClientRect();
    const gloveRect = glove?.getBoundingClientRect();
    const requiredLift = barRect && gloveRect ? Math.max(18, gloveRect.top - barRect.bottom + 5) : stage.clientHeight * .2;
    const lift = Math.min(stage.clientHeight * .285, requiredLift + 7);
    const duration = reducedMotion() ? 170 : Math.round((state.palaceKicks === 0 ? 980 : 820) * ceremonyPace());

    animateElement(keeper, [
      { transform: "translateX(-50%) translateY(0) scale(1)" },
      { transform: `translateX(calc(-50% + ${useLeft ? -2 : 2}px)) translateY(3px) scale(1,.965)`, offset: .16 },
      { transform: `translateX(calc(-50% + ${useLeft ? -4 : 4}px)) translateY(${-lift * .58}px) scale(1,1.012)`, offset: .43 },
      { transform: `translateX(calc(-50% + ${useLeft ? -5 : 5}px)) translateY(${-lift}px) scale(1,1.025)`, offset: .61 },
      { transform: "translateX(-50%) translateY(2px) scale(1,.98)", offset: .84 },
      { transform: "translateX(-50%) translateY(0) scale(1)" },
    ], { duration, easing: "cubic-bezier(.18,.7,.22,1)" });
    if (body) animateElement(body, [
      { transform: "translateY(0) rotate(0deg)" },
      { transform: `translateY(2px) rotate(${useLeft ? -2 : 2}deg)`, offset: .18 },
      { transform: `translateY(-2px) rotate(${useLeft ? -4 : 4}deg)`, offset: .58 },
      { transform: "translateY(0) rotate(0deg)" },
    ], { duration });
    if (arm) animateElement(arm, [
      { transform: "rotate(0deg)" },
      { transform: `rotate(${useLeft ? -76 : 76}deg)`, offset: .34 },
      { transform: `rotate(${useLeft ? -146 : 146}deg)`, offset: .6 },
      { transform: `rotate(${useLeft ? -68 : 68}deg)`, offset: .79 },
      { transform: "rotate(0deg)" },
    ], { duration });
    if (lowerArm) animateElement(lowerArm, [
      { transform: "rotate(0deg)" },
      { transform: `rotate(${useLeft ? -18 : 18}deg)`, offset: .42 },
      { transform: `rotate(${useLeft ? -30 : 30}deg)`, offset: .6 },
      { transform: "rotate(0deg)" },
    ], { duration });
    [leftLeg, rightLeg].forEach((leg, index) => leg && animateElement(leg, [
      { transform: "rotate(0deg) translateY(0)" },
      { transform: `rotate(${index ? -8 : 8}deg) translateY(4px)`, offset: .18 },
      { transform: `rotate(${index ? 5 : -5}deg) translateY(-1px)`, offset: .55 },
      { transform: "rotate(0deg) translateY(0)" },
    ], { duration }));
    [leftLowerLeg, rightLowerLeg].forEach((leg, index) => leg && animateElement(leg, [
      { transform: "rotate(0deg)" },
      { transform: `rotate(${index ? 16 : -16}deg)`, offset: .2 },
      { transform: `rotate(${index ? -7 : 7}deg)`, offset: .58 },
      { transform: "rotate(0deg)" },
    ], { duration }));
    if (bar) animateElement(bar, [
      { transform: "translate(0,0)", filter: "brightness(1)" },
      { transform: "translate(0,0)", filter: "brightness(1.7) drop-shadow(0 0 4px rgba(255,255,255,.9))", offset: .58 },
      { transform: "translate(-3px,1px)", offset: .61 },
      { transform: "translate(3px,-1px)", offset: .64 },
      { transform: "translate(-2px,1px)", offset: .67 },
      { transform: "translate(1px,0)", offset: .7 },
      { transform: "translate(0,0)", filter: "brightness(1)" },
    ], { duration });
    window.setTimeout(() => {
      sound("gloves");
      haptic(36);
      stage.classList.add("crossbar-contact");
      window.setTimeout(() => stage.classList.remove("crossbar-contact"), 330);
    }, reducedMotion() ? 65 : duration * .59);
    await sleep(duration);
    if (token !== state.sequence) return false;
    keeper.querySelectorAll(".keeper-arm,.keeper-lower-arm,.keeper-leg,.keeper-lower-leg,.keeper-body-group").forEach((part) => { part.style.transform = ""; });
    positionKeeperOnLine();
    return true;
  }


  async function keeperSettleRoutine(token) {
    positionKeeperOnLine();
    const body = keeper.querySelector(".keeper-body-group");
    const leftArm = keeper.querySelector(".keeper-arm-left");
    const rightArm = keeper.querySelector(".keeper-arm-right");
    const variant = keeperRoutineIndex++ % 4;
    const duration = reducedMotion() ? 140 : Math.round((variant === 1 ? 690 : 620) * ceremonyPace());
    const keeperFrames = variant === 0 ? [
      { transform: "translateX(-50%) translate(0,0) scale(1)" },
      { transform: "translateX(-50%) translate(-7px,1px) scale(1,.985)", offset: .22 },
      { transform: "translateX(-50%) translate(7px,-4px) scale(1.01)", offset: .48 },
      { transform: "translateX(-50%) translate(0,2px) scale(1,.97)", offset: .72 },
      { transform: "translateX(-50%) translate(0,0) scale(1)" },
    ] : variant === 1 ? [
      { transform: "translateX(-50%) translate(0,0) scale(1)" },
      { transform: "translateX(-50%) translate(0,3px) scale(1,.975)", offset: .2 },
      { transform: "translateX(-50%) translate(0,-5px) scale(1.01)", offset: .42 },
      { transform: "translateX(-50%) translate(0,2px) scale(1,.98)", offset: .66 },
      { transform: "translateX(-50%) translate(0,-3px) scale(1.008)", offset: .82 },
      { transform: "translateX(-50%) translate(0,0) scale(1)" },
    ] : variant === 2 ? [
      { transform: "translateX(-50%) translate(0,0) scale(1)" },
      { transform: "translateX(-50%) translate(-11px,0) scale(1)", offset: .35 },
      { transform: "translateX(-50%) translate(-7px,0) scale(1)", offset: .58 },
      { transform: "translateX(-50%) translate(0,0) scale(1)" },
    ] : [
      { transform: "translateX(-50%) translate(0,0) scale(1)" },
      { transform: "translateX(-50%) translate(5px,1px) scale(1)", offset: .3 },
      { transform: "translateX(-50%) translate(-4px,1px) scale(1)", offset: .58 },
      { transform: "translateX(-50%) translate(0,0) scale(1)" },
    ];
    animateElement(keeper, keeperFrames, { duration, easing: "cubic-bezier(.2,.64,.2,1)" });
    if (body) animateElement(body, [
      { transform: "translateY(0) rotate(0deg)" },
      { transform: `translateY(${variant === 1 ? -2 : 1}px) rotate(${variant === 2 ? -2 : variant === 3 ? 2 : 0}deg)`, offset: .48 },
      { transform: "translateY(2px) scaleY(.985) rotate(0deg)", offset: .72 },
      { transform: "translateY(0) rotate(0deg)" },
    ], { duration });
    if (leftArm) animateElement(leftArm, variant === 3 ? [
      { transform: "rotate(0deg)" }, { transform: "rotate(-38deg)", offset: .4 }, { transform: "rotate(-10deg)" },
    ] : variant === 1 ? [
      { transform: "rotate(0deg)" }, { transform: "rotate(-22deg)", offset: .38 }, { transform: "rotate(-6deg)" },
    ] : [{ transform: "rotate(0deg)" }, { transform: "rotate(-15deg)", offset: .55 }, { transform: "rotate(-5deg)" }], { duration });
    if (rightArm) animateElement(rightArm, variant === 3 ? [
      { transform: "rotate(0deg)" }, { transform: "rotate(72deg)", offset: .4 }, { transform: "rotate(14deg)" },
    ] : variant === 1 ? [
      { transform: "rotate(0deg)" }, { transform: "rotate(22deg)", offset: .38 }, { transform: "rotate(6deg)" },
    ] : [{ transform: "rotate(0deg)" }, { transform: "rotate(15deg)", offset: .55 }, { transform: "rotate(5deg)" }], { duration });
    await sleep(duration);
    if (token !== state.sequence) return false;
    positionKeeperOnLine();
    return true;
  }

  function refreshBottleNotes() {
    const directions = shuffled(['L', 'C', 'R']);
    ['bottleNote1', 'bottleNote2', 'bottleNote3'].forEach((id, index) => {
      const note = $(id);
      if (note) note.textContent = `${index + 1} · ${directions[index]}`;
    });
  }


  async function keeperBottleRoutine(token) {
    if (!keeperBottle) return keeperSettleRoutine(token);
    positionKeeperOnLine();
    refreshBottleNotes();
    const stageRect = stage.getBoundingClientRect();
    const keeperRect = keeper.getBoundingClientRect();
    const bottleRect = keeperBottle.getBoundingClientRect();
    const delta = bottleRect.left + bottleRect.width * .5 - (keeperRect.left + keeperRect.width * .5) + Math.max(10, keeperRect.width * .18);
    const duration = reducedMotion() ? 260 : Math.round((state.palaceKicks === 0 ? 1650 : 760) * ceremonyPace());
    const body = keeper.querySelector('.keeper-body-group');
    const head = keeper.querySelector('.keeper-head-group');
    const leftArm = keeper.querySelector('.keeper-arm-left');
    const rightArm = keeper.querySelector('.keeper-arm-right');
    stage.classList.add('bottle-reading');
    keeperBottle.classList.add('is-read');
    setStatus('Verbruggen reads his penalty notes', 'He walks to the bottle, studies the notes, then returns to the centre of the goal line.');
    animateElement(keeper, [
      { transform: 'translateX(-50%) translate(0,0) scale(1)' },
      { transform: `translateX(-50%) translate(${delta * .55}px,2px) scale(1)`, offset: .14 },
      { transform: `translateX(-50%) translate(${delta}px,5px) scale(.99)`, offset: .25 },
      { transform: `translateX(-50%) translate(${delta}px,11px) scale(.98,.92)`, offset: .30 },
      { transform: `translateX(-50%) translate(${delta}px,11px) scale(.98,.92)`, offset: .76 },
      { transform: `translateX(-50%) translate(${delta}px,2px) scale(1)`, offset: .81 },
      { transform: `translateX(-50%) translate(${delta * .48}px,0) scale(1)`, offset: .9 },
      { transform: 'translateX(-50%) translate(0,0) scale(1)' },
    ], { duration, easing: 'cubic-bezier(.2,.58,.22,1)' });
    if (body) animateElement(body, [
      { transform: 'rotate(0deg) translateY(0)' },
      { transform: 'rotate(-5deg) translateY(0)', offset: .25 },
      { transform: 'rotate(-14deg) translateY(7px)', offset: .32 },
      { transform: 'rotate(-14deg) translateY(7px)', offset: .75 },
      { transform: 'rotate(0deg) translateY(0)' },
    ], { duration });
    if (head) animateElement(head, [
      { transform: 'rotate(0deg)' },
      { transform: 'rotate(-10deg)', offset: .3 },
      { transform: 'rotate(-24deg) translateY(2px)', offset: .34 },
      { transform: 'rotate(-24deg) translateY(2px)', offset: .74 },
      { transform: 'rotate(7deg)', offset: .86 },
      { transform: 'rotate(0deg)' },
    ], { duration });
    if (leftArm) animateElement(leftArm, [{ transform:'rotate(0deg)' }, { transform:'rotate(-22deg)', offset:.34 }, { transform:'rotate(-46deg)', offset:.48 }, { transform:'rotate(-46deg)', offset:.69 }, { transform:'rotate(0deg)' }], { duration });
    if (rightArm) animateElement(rightArm, [{ transform:'rotate(0deg)' }, { transform:'rotate(18deg)', offset:.34 }, { transform:'rotate(34deg)', offset:.48 }, { transform:'rotate(34deg)', offset:.69 }, { transform:'rotate(0deg)' }], { duration });
    // The bottle remains fixed beside the post; only the goalkeeper moves.
    await sleep(duration);
    stage.classList.remove('bottle-reading');
    keeperBottle.classList.remove('is-read');
    if (token !== state.sequence) return false;
    positionKeeperOnLine();
    return true;
  }


  async function keeperRoutine(kind, token) {
    if (kind !== "palace") return keeperSettleRoutine(token);
    const kick = state.palaceKicks;
    if (kick === 0) {
      if (!(await keeperBottleRoutine(token))) return false;
      if (token !== state.sequence) return false;
      setStatus("Verbruggen checks the frame", "He touches the crossbar and settles on the line.");
      if (!(await keeperBarTouchRoutine(kind, token))) return false;
      return keeperSettleRoutine(token);
    }
    const variation = kick % 3;
    if (variation === 1) {
      setStatus("Verbruggen stays active", "A short bounce and glove adjustment before the whistle.");
      return keeperSettleRoutine(token);
    }
    if (variation === 2) {
      setStatus("Verbruggen checks the frame", "A quick crossbar touch, then back to the centre.");
      if (!(await keeperBarTouchRoutine(kind, token))) return false;
      return keeperSettleRoutine(token);
    }
    if (!(await keeperBottleRoutine(token))) return false;
    return keeperSettleRoutine(token);
  }

  async function refereeCheck(token) {
    const rightArm = referee.querySelector(".referee-arm-right");
    const leftArm = referee.querySelector(".referee-arm-left");
    const head = referee.querySelector(".referee-head-group");
    const duration = reducedMotion() ? 140 : Math.round(820 * ceremonyPace());
    stage.classList.add("referee-checking");
    animateElement(referee, [
      { transform: "translate(-50%,0) rotate(-4deg)" },
      { transform: "translate(-56%,-2px) rotate(-6deg)", offset: .28 },
      { transform: "translate(-52%,0) rotate(-5deg)", offset: .58 },
      { transform: "translate(-50%,0) rotate(-4deg)" },
    ], { duration, easing:"cubic-bezier(.2,.55,.25,1)" });
    if (head) animateElement(head, [
      { transform: "rotate(-5deg)" },
      { transform: "rotate(-14deg)", offset: .25 },
      { transform: "rotate(8deg)", offset: .52 },
      { transform: "rotate(-3deg)" },
    ], { duration });
    if (leftArm) animateElement(leftArm, [
      { transform: "rotate(-8deg)" },
      { transform: "rotate(-34deg)", offset: .34 },
      { transform: "rotate(-12deg)" },
    ], { duration });
    if (rightArm) animateElement(rightArm, [
      { transform: "rotate(-18deg)" },
      { transform: "rotate(-64deg)", offset: .54 },
      { transform: "rotate(-82deg)", offset: .78 },
      { transform: "rotate(-58deg)" },
    ], { duration });
    await sleep(duration);
    stage.classList.remove("referee-checking");
    return token === state.sequence;
  }

  function refereeSignal(scored) {
    const rightArm = referee.querySelector(".referee-arm-right");
    const leftArm = referee.querySelector(".referee-arm-left");
    const head = referee.querySelector(".referee-head-group");
    const duration = reducedMotion() ? 140 : 720;
    stage.classList.add("referee-observing");
    if (head) animateElement(head, [
      { transform: "rotate(-3deg)" },
      { transform: "rotate(-14deg)", offset:.28 },
      { transform: "rotate(7deg)", offset:.62 },
      { transform: "rotate(0deg)" }
    ], { duration });
    if (scored) {
      if (rightArm) animateElement(rightArm, [
        { transform: "rotate(-58deg)" },
        { transform: "rotate(24deg)", offset:.55 },
        { transform: "rotate(12deg)" }
      ], { duration });
      animateElement(referee, [
        { transform: "translate(-50%,0) rotate(-4deg)" },
        { transform: "translate(-61%,-1px) rotate(-7deg)", offset:.62 },
        { transform: "translate(-58%,0) rotate(-5deg)" }
      ], { duration });
    } else {
      if (leftArm) animateElement(leftArm, [
        { transform: "rotate(-8deg)" },
        { transform: "rotate(-48deg)", offset:.58 },
        { transform: "rotate(-20deg)" }
      ], { duration });
      if (rightArm) animateElement(rightArm, [
        { transform: "rotate(-58deg)" },
        { transform: "rotate(38deg)", offset:.6 },
        { transform: "rotate(12deg)" }
      ], { duration });
    }
    window.setTimeout(()=>stage.classList.remove("referee-observing"),duration+80);
  }

  async function preKickCeremony(side, token) {
    crowdReaction("crowd-hush");
    setStatus("The ball is set", side === "albion" ? "The referee checks the spot and the Palace goalkeeper." : "Verbruggen reads his notes, checks the crossbar and returns to the goal line.");
    if (!(await animateBallPlacement(side, token))) return false;
    setStatus("Referee checks the penalty", side === "albion" ? "The Palace goalkeeper stays on the line." : "Verbruggen finishes his routine, returns to the line and faces the taker.");
    const ok = await Promise.all([keeperRoutine(side, token), refereeCheck(token)]);
    if (token !== state.sequence || ok.includes(false)) return false;
    if (side === "albion") {
      sound("whistle");
      await sleep(reducedMotion() ? 70 : 180);
    }
    return token === state.sequence;
  }

  function resultDecision() {
    const regulation = state.albionKicks < 5 || state.palaceKicks < 5;
    const albionLeft = Math.max(0, 5 - state.albionKicks);
    const palaceLeft = Math.max(0, 5 - state.palaceKicks);
    if (regulation) {
      if (state.albionGoals > state.palaceGoals + palaceLeft) return { finished: true, albionWon: true };
      if (state.palaceGoals > state.albionGoals + albionLeft) return { finished: true, albionWon: false };
      return { finished: false, albionWon: false };
    }
    // Sudden death can finish only after both sides have taken the same number of kicks.
    if (state.albionKicks === state.palaceKicks && state.albionGoals !== state.palaceGoals) {
      return { finished: true, albionWon: state.albionGoals > state.palaceGoals };
    }
    return { finished: false, albionWon: false };
  }

  async function prepareAlbionKick() {
    const token = ++state.sequence;
    resetVisuals();
    keeper.classList.add("opposition-keeper");
    stage.classList.remove("palace-kick");
    state.phase = "albion-prep";
    document.body.classList.add("shootout-playing");
    state.locked = true;
    state.reactionOpen = false;
    readyPanel.hidden = true;
    $("keyboardHint")?.removeAttribute("hidden");
    if (panenka) panenka.disabled = true;
    panenka.closest(".shot-style-controls")?.setAttribute("hidden", "");
    const player = takerAt("albion", state.albionKicks);
    applyTakerPose(player, state.albionKicks);
    state.pendingRunStyle = player.style || "direct";
    state.pendingRunProfile = chooseRunUpProfile(player.foot, state.pendingRunStyle);
    setApproachLabel(player.foot, state.pendingRunProfile);
    setTakerReadyPosition(state.pendingRunProfile, state.pendingRunStyle);
    $("penaltyTakerName").textContent = `${player.number ? `#${player.number} · ` : ""}${player.name} · ${player.foot === "left" ? "left-footed" : "right-footed"}`;
    $("penaltyShirt").textContent = player.number ? String(player.number) : "";
    $("turnBadge").textContent = "ALBION PENALTY";
    $("turnBadge").className = "turn-badge albion-turn";
    $("stageInstruction").textContent = "Wait for the whistle";
    stage.setAttribute("aria-label", "Albion penalty. Wait for the referee, then drag or move inside the goal and release to shoot.");
    renderScore();
    state.aim = { x: 0.5, y: 0.5 };
    setReticle(0.5, 0.5);
    reticle.hidden = true;
    if (!(await preKickCeremony("albion", token))) return;
    state.phase = "albion-aim";
    if (lowShotControls) lowShotControls.hidden = !mobilePenaltyLayout();
    setReticle(0.5, 0.5);
    reticle.hidden = false;
    state.locked = false;
    stage.classList.add("is-aiming");
    stage.classList.remove("is-locked", "crowd-hush");
    if (panenka) {
      const showBonus = state.albionKicks >= 2;
      panenka.disabled = !showBonus;
      panenka.closest(".shot-style-controls")?.toggleAttribute("hidden", !showBonus);
    }
    $("stageInstruction").textContent = mobilePenaltyLayout()
      ? "Swipe to shoot · Low-corner buttons below"
      : "Drag to aim, release to shoot";
    setStatus("Pick your spot", mobilePenaltyLayout()
      ? "Aim right down to the white line, or use the Low left / centre / right buttons."
      : "Aim up to 5% beyond the posts or crossbar, but outside placement can miss.");
  }

  function preparePalaceKick() {
    ++state.sequence;
  
  resetVisuals();
    keeper.classList.remove("opposition-keeper");
    stage.classList.add("palace-kick", "is-waiting");
    state.phase = "palace-ready";
    state.locked = true;
    state.reactionOpen = false;
    state.aim = { x: 0.5, y: 0.5 };
    reticle.hidden = true;
    readyPanel.hidden = false;
    if (panenka) panenka.disabled = true;
    panenka.closest(".shot-style-controls")?.setAttribute("hidden", "");
    const player = takerAt("palace", state.palaceKicks);
    applyTakerPose(player, state.palaceKicks + 20);
    state.pendingRunStyle = player.style || "direct";
    state.pendingRunProfile = chooseRunUpProfile(player.foot, state.pendingRunStyle);
    setTakerReadyPosition(state.pendingRunProfile, state.pendingRunStyle);
    $("penaltyTakerName").textContent = `${player.number ? `#${player.number} · ` : ""}${player.name} · ${player.foot === "left" ? "left-footed" : "right-footed"}`;
    $("penaltyShirt").textContent = String(player.number || "PAL");
    $("turnBadge").textContent = "PALACE PENALTY · YOU ARE VERBRUGGEN";
    $("turnBadge").className = "turn-badge palace-turn";
    $("stageInstruction").textContent = "Press READY TO SAVE";
    stage.setAttribute("aria-label", "Palace penalty. Press Ready, read the run-up, then click or swipe towards the shot. You can dive only after the whistle, or hold centre.");
    setStatus("YOU ARE VERBRUGGEN", "Press READY. Shuffle until the whistle, then dive or stay still for centre.");
    readyButton.textContent = "READY TO SAVE";
    readyButton.focus({ preventScroll: true });
    renderScore();
  }

  function gaussian() {
    let u = 0, v = 0;
    while (!u) u = Math.random();
    while (!v) v = Math.random();
    return Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * v);
  }

  function classifyFrame(target) {
    if (!target) return null;
    const outsideLeft = target.x < 0;
    const outsideRight = target.x > 1;
    const outsideHigh = target.y < 0;
    if (!outsideLeft && !outsideRight && !outsideHigh) return null;
    const levelWithGoal = target.y >= -FRAME_CONTACT_MARGIN && target.y <= 1;
    const betweenPosts = target.x >= -FRAME_CONTACT_MARGIN && target.x <= 1 + FRAME_CONTACT_MARGIN;
    const clipsPost = levelWithGoal && (
      (outsideLeft && target.x >= -FRAME_CONTACT_MARGIN) ||
      (outsideRight && target.x <= 1 + FRAME_CONTACT_MARGIN)
    );
    const clipsCrossbar = outsideHigh && target.y >= -FRAME_CONTACT_MARGIN && betweenPosts;
    return clipsPost || clipsCrossbar ? "woodwork" : "miss";
  }

  async function takeAlbionPenalty(aim) {
    if (state.phase !== "albion-aim" || state.locked || state.finished) return;
    const gameRun = state.gameRun;
    ensureAudio();
    if (tutorial && !tutorial.hidden) { tutorial.hidden = true; localStorage.setItem("albionShootoutTutorial", "done"); }
    const token = state.sequence;
    state.locked = true;
    state.phase = "albion-run";
    if (lowShotControls) lowShotControls.hidden = true;
    stage.classList.remove("is-aiming");
    stage.classList.add("is-locked", "crowd-hush");
    panenka.disabled = true;
    const settings = config();
    const player = takerAt("albion", state.albionKicks);
    applyTakerPose(player, state.albionKicks);
    const isPanenka=state.shotStyle==="panenka",mechanics=shotMechanics(aim,player),userPower=isPanenka?.56:mechanics.userPower,selectedStyle=isPanenka?"panenka":mechanics.shotType;if(isPanenka)state.panenkaAttempts+=1;
    const runProfile = state.pendingRunProfile || chooseRunUpProfile(player.foot, player.style);
    setApproachLabel(player.foot, runProfile);
    setStatus(`${player.name} begins the run-up`, `${runUpLabel(player.foot, runProfile)}. ${isPanenka ? "A disguised central chip." : "The goalkeeper stays on the line until contact."}`);
    const run = animateRunUp(false, player.foot, aim, player.style, runProfile);
    await sleep(reducedMotion() ? 100 : Math.max(390, run.duration * (mobilePenaltyLayout() ? .90 : .84)));
    if (token !== state.sequence || gameRun !== state.gameRun) return;

    const edge = Math.max(Math.abs(aim.x - .5), Math.abs(aim.y - .5));
    const playerAccuracy = player.accuracy ?? .75;
    const styleSpread=isPanenka?1:mechanics.spreadMultiplier;
    const powerSpread=userPower>.93?1+(userPower-.93)*2.1:userPower<.58?1.08:1;
    const spread=settings.shotSpread*(1+edge*1.75)*(1.18-playerAccuracy*.24)*styleSpread*powerSpread;
    const aimedTarget = nudgeShotDifficulty(aim);
    const resolved = isPanenka
      ? { x: clamp(.5 + gaussian() * .024, .43, .57), y: clamp(.61 + gaussian() * .024, .52, .68) }
      : { x: aimedTarget.x + gaussian() * spread, y: aimedTarget.y + gaussian() * spread };
    const frameResult = classifyFrame(resolved);
    const shotType = isPanenka ? "panenka" : selectedStyle;
    const disguise = player.disguise ?? .65;
    const keeperNoise = settings.keeperNoise * (1.12 - disguise * .22);
    const keeperHoldsCentre = !isPanenka && Math.random() < .12;
    const keeperGuess = keeperHoldsCentre
      ? { x: .5, y: clamp(.56 + gaussian() * .09, .34, .76) }
      : {
          x: clamp(resolved.x + gaussian() * keeperNoise, .04, .96),
          y: clamp(resolved.y + gaussian() * keeperNoise * .78, .06, .94),
        };
    if (isPanenka && Math.random() < .76) keeperGuess.x = Math.random() < .5 ? .12 : .88;
    const distance = Math.hypot(resolved.x - keeperGuess.x, (resolved.y - keeperGuess.y) * .88);
    const centralPenalty = Math.abs(resolved.x - .5) < .12 && resolved.y > .32;
    let saved = !frameResult && distance < settings.keeperReach + (centralPenalty ? .05 : 0);
    // r28: reduced keeper-read rescue and reach make scoring approximately 10% easier than r27 while preserving skill-based placement.
    const extraReadChance=settings.scoringDifficultyIncrease*(1.08-userPower*.38)*(selectedStyle==="placed"?1:.78);
    const extraRead = !frameResult && !saved && Math.random() < extraReadChance;
    if (extraRead) {
      saved = true;
      keeperGuess.x = clamp(resolved.x + gaussian() * .025, .035, .965);
      keeperGuess.y = clamp(resolved.y + gaussian() * .025, .05, .95);
    }
    const scored = !frameResult && !saved;
    const cleanHold = userPower < .72 && (distance < settings.keeperReach * .48 || (centralPenalty && extraRead));
    const saveType = cleanHold ? "CATCH" : extraRead && resolved.y < .42 ? "FINGERTIP SAVE" : userPower > .88 ? "PARRIED" : "BLOCKED";

    const playerPower = player.power ?? .76;
    const effectivePower = clamp(playerPower * .56 + userPower * .44 + (selectedStyle === "driven" ? .06 : selectedStyle === "placed" ? -.03 : -.16), .46, 1);
    const flightDuration = Math.round(settings.flight * (1.13 - effectivePower * .24));
    animateKeeperDive(keeperGuess, flightDuration * .9, saved);
    if (saved) await animateSavedShot(resolved, flightDuration, saveType, keeperGuess, shotType);
    else {
      const ballAnimation = animateBall(resolved, flightDuration, false, Boolean(frameResult), shotType);
      await ballAnimation?.finished.catch(() => {});
    }
    if (frameResult === "woodwork") {
      frameReaction(resolved);
      await animateWoodworkRebound(resolved);
    }
    if (gameRun !== state.gameRun) return;

    state.albionKicks += 1;
    if (scored) state.albionGoals += 1;
    if (saved) state.palaceSaves += 1;
    if (isPanenka && scored) state.panenkaGoals += 1;
    const albionOutcome = frameResult || (saved ? "saved" : "goal");
    state.albionResults.push({ scored, result: albionOutcome });
    state.albionShots.push({ x: resolved.x, y: resolved.y, result: albionOutcome, name: player.name, number: player.number, panenka: isPanenka, shotType, runUp: runProfile, foot: player.foot });
    refereeSignal(scored);

    if (scored) {
      netReaction(resolved, isPanenka ? .82 : 1);
      crowdReaction("crowd-albion-cheer", 1750);
      takerReaction(true, "albion");
      showDecision(isPanenka ? "PANENKA!" : "GOAL!", "goal");
      $("stageInstruction").textContent = "Goal for Brighton";
      setStatus("Goal for Brighton",isPanenka?"The keeper commits and the chip drops centrally.":resolved.x<.3||resolved.x>.7?"Excellent placement beyond the goalkeeper.":userPower>.84?"The pace beats the goalkeeper.":"The goalkeeper is sent the wrong way.");
      sound("goal"); window.setTimeout(() => sound("albionCheer"), 170); window.setTimeout(() => playAlbionChant(false), 240);
    } else if (saved) {
      crowdReaction("crowd-palace-cheer");
      takerReaction(false, "albion");
      showDecision("SAVED!", "save");
      $("stageInstruction").textContent = "Saved by the goalkeeper";
      setStatus("Palace save", "The goalkeeper makes contact before the line. The ball stays out and the net does not move.");
      sound("save"); sound("palaceCheer");
    } else if (frameResult === "woodwork") {
      crowdReaction("crowd-gasp");
      takerReaction(false, "albion");
      showDecision("OFF THE FRAME!", "miss");
      $("stageInstruction").textContent = "Off the frame";
      setStatus("So close", "The ambitious placement catches the post or crossbar.");
      sound("post"); sound("gasp");
    } else {
      crowdReaction("crowd-gasp");
      takerReaction(false, "albion");
      const missLabel = resolved.y < 0 ? "OVER!" : "WIDE!";
      showDecision(missLabel, "miss");
      $("stageInstruction").textContent = resolved.y < 0 ? "Over the crossbar" : "Wide of the goal";
      setStatus("Missed", resolved.y < 0 ? "The shot clears the crossbar." : "The shot passes outside the post.");
      sound("gasp");
    }

    setShotStyle("normal");
    renderScore();
    const outcome = resultDecision();
    await sleep(reducedMotion() ? 360 : Math.round(1725 * ceremonyPace()));
    if (gameRun !== state.gameRun) return;
    if (outcome.finished) finishShootout(outcome.albionWon);
    else preparePalaceKick();
  }

  function randomPalaceTarget() {
    const settings = config();
    const miss = Math.random() < settings.palaceMiss;
    const options = [
      { x: .18, y: .30, weight: .65 }, { x: .16, y: .78, weight: 1.75 },
      { x: .82, y: .30, weight: .65 }, { x: .84, y: .78, weight: 1.75 },
      { x: .27, y: .55, weight: 1.55 }, { x: .73, y: .55, weight: 1.55 },
      { x: .50, y: .66, weight: 1.9 }, { x: .50, y: .36, weight: .75 },
    ];
    const pool = options.flatMap((item) => Array(Math.max(1, Math.round(item.weight * 5))).fill(item));
    const base = pool[Math.floor(Math.random() * pool.length)];
    const spread = .026;
    if (!miss) return { target: { x: clamp(base.x + gaussian() * spread, .025, .975), y: clamp(base.y + gaussian() * spread, .035, .965) }, miss: false };
    if (Math.random() < .58) return { target: { x: Math.random() < .5 ? -.062 : 1.062, y: clamp(base.y, .08, .92) }, miss: true };
    return { target: { x: clamp(base.x, .08, .92), y: -.065 }, miss: true };
  }

  async function beginPalacePenalty() {
    if (state.phase !== "palace-ready" || state.finished) return;
    const gameRun = state.gameRun;
    ensureAudio();
    const token = ++state.sequence;
    const returnPitchFocus = readyPanel.contains(document.activeElement);
    readyPanel.hidden = true;
    if (returnPitchFocus) stage.focus({ preventScroll: true });
    // Keep controls help visible throughout the game.
    $("stageInstruction").textContent = "Referee checks the penalty";
    setStatus("You are Verbruggen", "Move to shuffle on the goal line before the whistle. Dive only after the whistle.");
    reticle.hidden = true;
    state.phase = "palace-prep";
    state.locked = true;
    state.userDive = null;
    state.reactionOpen = false;
    state.pointerStart = null;
    state.pointerLast = null;
    state.activePointerId = null;
    state.pendingDive = null;
    state.mouseSaveAnchor = null;
    delete stage.dataset.earlyCommit;
    if (keeperChoiceMarker) keeperChoiceMarker.hidden = true;
    stage.removeAttribute("data-save-choice");
    stage.classList.remove("is-waiting");
    stage.classList.add("palace-kick", "is-locked");
    const player = takerAt("palace", state.palaceKicks);
    applyTakerPose(player, state.palaceKicks + 20);
    const plan = randomPalaceTarget();
    state.palaceTarget = plan.target;
    state.palaceMiss = plan.miss;
    state.currentShotPower=shotPowerFor(player,state.palaceTarget);
    state.currentReactionWindow=reactionWindowFor(player,state.palaceTarget);
    state.currentShotFlight=shotFlightFor(player,state.palaceTarget);
    state.currentShotCornerLoad=Math.min(1,Math.abs(state.palaceTarget.x-.5)*1.5+Math.max(0,.42-state.palaceTarget.y)*.7);
    if (!(await preKickCeremony("palace", token))) return;

    state.phase = "palace-prewhistle";
    state.locked = false;
    stage.classList.remove("is-locked");
    stage.classList.add("pre-whistle-save-window");
    preWhistleControls.hidden = false;
    $("stageInstruction").textContent = "Shuffle along the line — no diving before the whistle";
    setStatus("Stay on the line", "Move left or right to shuffle along the line. Dive only after the referee whistles.");
    // Accessibility: reduced-motion users get the same decision time, not less.
    await sleep(1900);
    if (token !== state.sequence) return;
    preWhistleControls.hidden = true;
    stage.classList.remove("pre-whistle-save-window");

    // A shuffle must end before a new touch can initiate a dive.
    if (state.pointerStart) clearPointerTracking();
    fallbackTouchStart = null;
    state.phase = "palace-run"; // Diving unlocks exactly when the whistle sounds.
    keeper.style.transition = ""; // Stop pre-whistle shuffle easing before dives.
    sound("whistle");
    await sleep(reducedMotion() ? 70 : 180);
    if (token !== state.sequence) return;

    const settings = config();
    const runDuration = Math.round(player.delay * settings.runUpScale);
    const runProfile = state.pendingRunProfile || chooseRunUpProfile(player.foot, player.style || "direct");
    setApproachLabel(player.foot, runProfile);
    setStatus("Palace begin the run-up",`${runUpLabel(player.foot,runProfile)}. ${runUpClue(state.palaceTarget,player,player.foot,runProfile)}`);
    if (!state.pendingDive) animateKeeperSetStep(state.palaceTarget,player,runProfile);
    const run = animateRunUp(true, player.foot, state.palaceTarget, player.style || "direct", runProfile);
    const actualRun = Math.max(runDuration, run.duration);
    const waitBeforeWindow = Math.max(80, actualRun - settings.preContactWindow);
    await sleep(reducedMotion() ? 80 : waitBeforeWindow);
    if (token !== state.sequence || state.phase !== "palace-run") return;

    $("stageInstruction").textContent = "Get ready";
    setStatus("Final stride", "Read the body shape. Your save input opens at ball contact.");
    await sleep(reducedMotion() ? 45 : settings.preContactWindow);
    if (token !== state.sequence || state.phase !== "palace-run") return;

    state.phase = "save";
    state.reactionOpen = true;
    state.contactAt = performance.now();
    if (state.pendingDive) {
      const pending = state.pendingDive;
      const earlyTiming = Math.max(-1200, pending.at - state.contactAt);
      state.pendingDive = null;
      takeUserDive(pending.point, pending.source, earlyTiming, false);
    }
    state.pointerStart = null;
    state.pointerLast = null;
    stage.classList.remove("is-locked");
    window.clearTimeout(state.centreHoldTimer);
    state.centreHoldTimer = 0;
    state.centreHoldPoint = null;
    clearSaveFeedback();
    window.clearTimeout(state.reactionTimer);
    if (state.userDive) {
      stage.classList.remove("is-save-window");
      cue.hidden = true;
      $("stageInstruction").textContent = "Early gamble in motion";
      setStatus("Committed early", `${state.userDive.zone}. The shot is now on its way.`);
    } else {
      stage.classList.add("is-save-window");
      cue.hidden = false;
      $("stageInstruction").textContent = matchMedia(MOBILE_PENALTY_QUERY).matches ? "React now — swipe, or stay centre" : "React now — click/flick, or stay centre";
      setStatus("React now","Ball struck · "+state.currentReactionWindow+" ms reaction window. Swipe/click the exact reach point, or hold centre.");
      window.setTimeout(() => { cue.hidden = true; }, reducedMotion() ? 150 : 420);
      state.reactionTimer = window.setTimeout(() => {
        state.reactionOpen = false;
        stage.classList.remove("is-save-window");
      }, state.currentReactionWindow);
    }

    // Start the ball immediately, then lock the outcome while it is still in front of the goal.
    const approachDuration = reducedMotion() ? 80 : Math.min(state.currentShotFlight-25,Math.max(settings.contactDecisionDelay,state.currentReactionWindow+40));
    crowdReaction("crowd-gasp", Math.max(520,state.currentShotFlight));
    stage.classList.add("camera-contact");
    window.setTimeout(()=>stage.classList.remove("camera-contact"),reducedMotion()?140:Math.max(480,state.currentShotFlight));
    const approach = animateBallApproach(state.palaceTarget, approachDuration, "driven");
    await approach.animation?.finished.catch(() => {});
    if (gameRun !== state.gameRun) return;
    state.saveResolutionLocked = true;
    state.reactionOpen = false;
    cancelCentreHold();
    stage.classList.remove("is-save-window");
    window.clearTimeout(state.reactionTimer);

    let saved=false;
    let saveType="";
    const passiveCentre=!state.userDive&&!state.palaceMiss&&Math.abs(state.palaceTarget.x-.5)<.12&&state.palaceTarget.y>.30;
    if(passiveCentre){
      state.userDive={x:.5,y:.56,rawX:.5,rawY:.56,timing:Math.min(160,state.currentReactionWindow*.34),source:"stay-centre",zone:"Stay centre",label:"Held the centre"};
      showKeeperChoice({x:.5,y:.56},"stay-centre");
      animateKeeperBlock({x:.5,y:.56},Math.max(500,state.currentShotFlight*.72));
    }
    if(!state.palaceMiss&&state.userDive){
      const resolution=resolveKeeperSave(state.palaceTarget,state.userDive,{
        power:state.currentShotPower,
        reactionWindow:state.currentReactionWindow,
        flight:state.currentShotFlight,
        cornerLoad:state.currentShotCornerLoad
      });
      saved=resolution.saved;
      saveType=resolution.saveType;
      state.userDive.reach=resolution.reach;
      state.userDive.distance=resolution.distance;
      state.userDive.edge=resolution.edge;
      state.userDive.reachScore=resolution.reachScore;
      state.userDive.directionQuality=resolution.directionQuality;
      state.userDive.timingQuality=resolution.timingQuality;
    }

    const scored = !state.palaceMiss && !saved;
    const remainingFlight = Math.max(285,state.currentShotFlight-approachDuration);
    if (saved) await animateSavedShot(state.palaceTarget, remainingFlight, saveType, state.userDive, "driven", { silentKick: true, from: approach.point });
    else {
      const ballAnimation = animateBall(state.palaceTarget, remainingFlight, false, state.palaceMiss, "driven", { silentKick: true, from: approach.point });
      await ballAnimation?.finished.catch(() => {});
    }
    if (gameRun !== state.gameRun) return;
    if (state.palaceMiss) frameReaction(state.palaceTarget);
    state.palaceKicks += 1;
    if (scored) state.palaceGoals += 1;
    if (saved) {
      state.userSaves += 1;
      if (saveType === "CATCH") state.catches += 1;
      if (saveType === "FINGERTIP SAVE") state.fingertips += 1;
    }
    const palaceOutcome = state.palaceMiss ? "miss" : saved ? "saved" : "goal";
    state.palaceResults.push({ scored, result: palaceOutcome });
    state.palaceShots.push({ x: state.palaceTarget.x, y: state.palaceTarget.y, result: palaceOutcome, name: player.name, saveType, power: state.currentShotPower, reactionWindow: state.currentReactionWindow, reactionMs: state.userDive ? Math.round(state.userDive.timing) : null, dive: state.userDive ? { x: state.userDive.x, y: state.userDive.y } : null, reachScore: Number.isFinite(state.userDive?.reachScore) ? Number(state.userDive.reachScore.toFixed(3)) : null, directionQuality: Number.isFinite(state.userDive?.directionQuality) ? Number(state.userDive.directionQuality.toFixed(3)) : null });
    refereeSignal(scored);

    if (saved) {
      crowdReaction("crowd-albion-cheer", 1850);
      showDecision(saveType, "save");
      const timingText = reactionLabel(state.userDive);
      $("stageInstruction").textContent = "Saved by Verbruggen";
      setStatus("Verbruggen saves", `${timingText} · ${state.userDive?.zone || "committed save"} · ${saveType.toLowerCase()}.`);
      showSaveFeedback(saveFeedbackText(true, saveType), "save");
      window.setTimeout(() => sound("albionCheer"), 90);
      await exceptionalSaveReplay(state.palaceTarget, saveType, state.userDive);
      keeperCelebration();
      takerReaction(false, "palace");
    } else if (state.palaceMiss) {
      crowdReaction("crowd-albion-cheer");
      takerReaction(false, "palace");
      showDecision("PALACE MISS!", "miss");
      $("stageInstruction").textContent = "Palace miss";
      setStatus("It stays out", "The Palace taker fails to find the target.");
      showSaveFeedback(state.userDive ? `Palace miss · ${saveFeedbackText(false)}` : "Palace miss · no save needed", "miss");
      sound("post"); sound("albionCheer");
    } else {
      netReaction(state.palaceTarget);
      crowdReaction("crowd-palace-cheer");
      takerReaction(true, "palace");
      showDecision("PALACE SCORE", "goal");
      $("stageInstruction").textContent = "Palace score";
      setStatus("Palace score", state.userDive ? "Verbruggen stretches but cannot quite reach it." : "No dive was made in the available window.");
      showSaveFeedback(state.userDive ? saveFeedbackText(false) : "No save input registered", "goal");
      sound("goal"); window.setTimeout(() => sound("palaceCheer"), 170);
    }

    renderScore();
    const outcome = resultDecision();
    await sleep(reducedMotion() ? 370 : Math.round(1775 * ceremonyPace()));
    if (gameRun !== state.gameRun) return;
    if (outcome.finished) finishShootout(outcome.albionWon);
    else prepareAlbionKick();
  }

  function saveZoneName(point) {
    const horizontal = point.x < .34 ? "left" : point.x > .66 ? "right" : "centre";
    const vertical = point.y < .34 ? "high" : point.y > .66 ? "low" : "middle";
    return horizontal === "centre" && vertical === "middle" ? "Stay centre" : `${vertical} ${horizontal}`;
  }

  function showKeeperChoice(point, source = "choice") {
    if (!keeperChoiceMarker || !point) return;
    syncGoalBox();
    keeperChoiceMarker.hidden = false;
    keeperChoiceMarker.textContent = saveZoneName(point);
    keeperChoiceMarker.style.left = `${(goalBox.left + point.x * goalBox.width) * 100}%`;
    keeperChoiceMarker.style.top = `${(goalBox.top + point.y * goalBox.height) * 100}%`;
    keeperChoiceMarker.dataset.source = source;
    stage.dataset.saveChoice = saveZoneName(point).replace(/\s+/g,"-").toLowerCase();
  }

  function previewKeeper(point) {
    if (state.phase !== "save" || state.userDive) return;
    showKeeperChoice(point, state.phase === "save" ? "live" : "anticipated");
    const lean = clamp((point.x - .5) * 14, -7, 7);
    const crouch = clamp((point.y - .5) * 5, -2, 3);
    keeper.style.setProperty("--keeper-ready-x", `${lean}px`);
    keeper.style.setProperty("--keeper-ready-y", `${crouch}px`);
    const body = keeper.querySelector(".keeper-body-group");
    if (body) body.style.transform = `translate(${lean * .22}px,${crouch}px) rotate(${lean * .12}deg)`;
  }

  function queueEarlyDive(point, source = "after-whistle") {
    if (state.phase !== "palace-run" || state.pendingDive || state.userDive) return;
    const assisted = assistedDivePoint(point);
    state.pendingDive = { point: { ...point }, source, at: performance.now() };
    showKeeperChoice(point, "early");
    stage.dataset.earlyCommit = "true";
    $("stageInstruction").textContent = "Early gamble committed";
    setStatus("After-whistle dive", "Your movement committed Verbruggen during the run-up.");
    const duration = Math.max(610, config().flight * .92);
    const centralAction = Math.abs(assisted.x - .5) < .19;
    if (centralAction) animateKeeperBlock(assisted, duration);
    else animateKeeperDive(assisted, duration, true);
    haptic(10);
  }

  function takeUserDive(point,source="direct",timingOverride=null,animateDive=true){
    const override=Number.isFinite(timingOverride);
    if((!override&&(state.phase!=="save"||!state.reactionOpen))||state.userDive)return;
    const timing=override?timingOverride:performance.now()-state.contactAt,assisted=assistedDivePoint(point);
    state.userDive={x:assisted.x,y:assisted.y,rawX:point.x,rawY:point.y,timing,source,zone:saveZoneName(point)};
    showKeeperChoice(point,source);if(timing>=0)state.reactionTimes.push(Math.max(0,timing));
    state.userDive.label=reactionLabel(state.userDive);state.reactionOpen=false;stage.classList.remove("is-save-window");
    if(animateDive&&!state.saveResolutionLocked){
      const windowMs=Math.max(380,state.currentReactionWindow||config().postContactWindow),lateness=clamp(Math.max(0,timing)/windowMs,0,1);
      const duration=Math.round(clamp(config().flight*.88+lateness*150+Math.max(0,-timing)*.12,610,930));
      const centralAction=Math.abs(assisted.x-.5)<.16&&state.palaceTarget&&Math.abs(state.palaceTarget.x-.5)<.14;
      if(centralAction)animateKeeperBlock(assisted,duration);else animateKeeperDive(assisted,duration,true);
    }
  }

  function shotMapSvg(shots, label) {
    const dots = shots.map((shot, index) => {
      const x = clamp(shot.x, 0, 1) * 92 + 4;
      const y = clamp(shot.y, 0, 1) * 76 + 10;
      const cls = shot.result === "goal" ? "map-goal" : shot.result === "saved" ? "map-save" : shot.result === "woodwork" ? "map-frame" : "map-miss";
      const arrow = shot.dive ? `<path class="map-dive" d="M50 82 L${clamp(shot.dive.x,0,1)*92+4} ${clamp(shot.dive.y,0,1)*76+10}"/>` : "";
      return `${arrow}<g class="map-shot ${cls}" tabindex="0" role="button" data-shot-side="${label.startsWith("Map of Albion") ? "albion" : "palace"}" data-shot-index="${index}" aria-label="Details for kick ${index + 1}: ${shot.result}"><circle cx="${x}" cy="${y}" r="3.2"/><text x="${x}" y="${y + 1.2}" text-anchor="middle">${index + 1}</text></g>`;
    }).join("");
    return `<svg class="penalty-map-svg" viewBox="0 0 100 92" role="img" aria-label="${label}">
      <path class="map-frame-line" d="M4 86V8H96V86M4 8H96"/>
      <path class="map-net-line" d="M4 22H96M4 38H96M4 54H96M4 70H96M20 8V86M36 8V86M52 8V86M68 8V86M84 8V86"/>
      ${dots}
    </svg>`;
  }

  function shotSequence(shots) {
    return shots.map((shot, index) => `<li class="seq-${shot.result}"><b>${index + 1}</b><span>${shot.name || `Kick ${index + 1}`}</span><em>${shot.result === "goal" ? "Goal" : shot.result === "saved" ? "Saved" : shot.result === "woodwork" ? "Woodwork" : "Miss"}</em></li>`).join("");
  }

  function decisiveMoment(albionWon) {
    const lastPalace = state.palaceShots.at(-1);
    const lastAlbion = state.albionShots.at(-1);
    if (albionWon && lastPalace?.result === "saved") return "Winning save by Verbruggen";
    if (albionWon && lastAlbion?.result === "goal") return `Winning kick by ${lastAlbion.name}`;
    const fingertip = state.palaceShots.find((shot) => shot.saveType === "FINGERTIP SAVE");
    if (fingertip) return "Full-stretch fingertip save";
    return albionWon ? "Albion hold their nerve" : "Palace edge the decisive kick";
  }

  function finishShootout(albionWon) {
    state.finished = true;
    state.locked = true;
    state.phase = "finished";
    document.body.classList.remove("shootout-playing");
    ++state.sequence;
    cancelAnimations();
    stage.classList.remove("is-aiming", "is-save-window", "is-waiting");
    stage.classList.add("is-locked");
    readyPanel.hidden = true;
    panenka.disabled = true;
    $("turnBadge").textContent = albionWon ? "SEAGULLS WIN" : "PALACE WIN";
    $("turnBadge").className = `turn-badge ${albionWon ? "albion-turn" : "palace-turn"}`;
    $("penaltyTakerName").textContent = `Brighton ${state.albionGoals}–${state.palaceGoals} Palace`;
    $("stageInstruction").textContent = "Full time";
    showDecision(albionWon ? "SEAGULLS WIN!" : "PALACE WIN", albionWon ? "goal" : "miss");
    refereeSignal(albionWon);
    crowdReaction(albionWon ? "crowd-albion-cheer" : "crowd-palace-cheer", 2600);
    victoryCelebration(albionWon);
    if (albionWon && stage.classList.contains("palace-kick")) {
      animateElement(taker, [
        { opacity: 1, transform: taker.style.transform || "translate(-50%,0)" },
        { opacity: 0, transform: "translate(calc(-50% + 54px),8px) scale(.94)" }
      ], { duration: reducedMotion() ? 120 : 520, easing: "ease-out", fill: "forwards" });
      window.setTimeout(() => { taker.style.visibility = "hidden"; }, reducedMotion() ? 130 : 540);
    }
    if (albionWon && state.userSaves && state.palaceResults.at(-1)?.result === "saved") keeperCelebration();
    else if (albionWon) takerReaction(true, "albion");
    setStatus(albionWon ? "Brighton win the shoot-out" : "Palace take the shoot-out", albionWon ? "The players and home end celebrate the derby win." : "Restart and try to turn it around.");

    const saveRate = state.palaceKicks ? Math.round((state.userSaves / state.palaceKicks) * 100) : 0;
    const conversion = state.albionKicks ? Math.round((state.albionGoals / state.albionKicks) * 100) : 0;
    const averageReaction = state.reactionTimes.length
      ? Math.round(state.reactionTimes.reduce((sum, value) => sum + value, 0) / state.reactionTimes.length)
      : 0;
    summary.hidden = false;
    summary.innerHTML = `
      <p class="eyebrow">Full-time report</p>
      <h3>${albionWon ? "Brighton win under derby pressure" : "Palace edge the shoot-out"}</h3>
      <div class="shootout-summary-grid">
        <article><b>${conversion}%</b><span>Albion conversion</span></article>
        <article><b>${state.userSaves}</b><span>Verbruggen saves</span></article>
        <article><b>${saveRate}%</b><span>Save rate</span></article>
        <article><b>${averageReaction ? `${averageReaction} ms` : "—"}</b><span>Average reaction</span></article>
      </div>
      <div class="shootout-moment"><span>Moment of the shoot-out</span><b>${decisiveMoment(albionWon)}</b></div>
      <div class="penalty-story">
        <article><h4>Albion penalties</h4>${shotMapSvg(state.albionShots, "Map of Albion penalties")}<ol>${shotSequence(state.albionShots)}</ol></article>
        <article><h4>Palace penalties</h4>${shotMapSvg(state.palaceShots, "Map of Palace penalties and Verbruggen dives")}<ol>${shotSequence(state.palaceShots)}</ol></article>
      </div>
      <p id="shootoutShotDetail" class="shootout-shot-detail" aria-live="polite">Select a shot number on either goal map to see its outcome and direction.</p>
      <div class="penalty-map-legend" aria-label="Penalty map legend"><span class="map-goal-dot">Goal</span><span class="map-save-dot">Saved</span><span class="map-frame-dot">Woodwork</span><span class="map-miss-dot">Miss</span><span class="map-dive-key">Keeper dive</span></div>
      <p>${state.catches ? `${state.catches} clean ${state.catches === 1 ? "catch" : "catches"}. ` : ""}${state.fingertips ? `${state.fingertips} fingertip ${state.fingertips === 1 ? "save" : "saves"}. ` : ""}${state.panenkaAttempts ? `${state.panenkaGoals}/${state.panenkaAttempts} Panenkas scored.` : ""}</p>
      <button id="retakeShootoutFinal" class="retake-shootout-final" type="button">RETAKE SHOOT-OUT</button>`;

    const record = readRecord();
    record.played += 1;
    if (albionWon) record.wins += 1;
    record.saves += state.userSaves;
    record.bestSaveRate = Math.max(record.bestSaveRate, saveRate);
    localStorage.setItem("albionShootoutRecord", JSON.stringify(record));
    localStorage.setItem("albionShootoutSavedAt", new Date().toISOString());
    renderRecord();
    shareButton.hidden = false;
    shareButton.dataset.shareText = `Brighton ${state.albionGoals}–${state.palaceGoals} Palace. I made ${state.userSaves} ${state.userSaves === 1 ? "save" : "saves"} as Bart Verbruggen in the Albion Fan Hub shoot-out.`;
  }

  function resetGame() {
    window.clearTimeout(state.reactionTimer);
    window.clearTimeout(state.centreHoldTimer);
    ++state.sequence;
    Object.assign(state, {
      phase: "loading",
      locked: true,
      finished: false,
      gameRun: state.gameRun + 1,
      albionResults: [],
      palaceResults: [],
      albionGoals: 0,
      palaceGoals: 0,
      albionKicks: 0,
      palaceKicks: 0,
      palaceSaves: 0,
      userSaves: 0,
      reactionTimes: [],
      catches: 0,
      fingertips: 0,
    albionShots: [],
    palaceShots: [],
      panenkaAttempts: 0,
      panenkaGoals: 0,
      contactAt: 0,
      reactionOpen: false,
      palaceTarget: null,
      palaceMiss: false,
      userDive: null,
      pointerStart: null,
      pointerLast: null,
      activePointerId: null,
      pendingDive: null,
      mouseSaveAnchor: null,
      aimPointerActive: false,
    takerPose: "relaxed",
      aimDragMoved: false,
      centreHoldTimer: 0,
    centreHoldPoint: null,
    collisionFrame: 0,
      saveResolutionLocked: false,
      shotStyle: "normal",
    aimGesture: { distance: 0, duration: 0, speed: 0.42 },
      ceremonySkip: false,
      albionOrder: shuffledIndexes(albionTakers.length),
      palaceOrder: shuffledIndexes(palaceTakers.length),
    });
    summary.hidden = true;
    summary.innerHTML = "";
    shareButton.hidden = true;
    if (celebrationPlayers) celebrationPlayers.hidden = true;
    if (confetti) confetti.hidden = true;
    resetCrowd();
    setShotStyle("normal");
    prepareAlbionKick();
  }

  function pointerDistance(a, b) {
    if (!a || !b) return 0;
    return Math.hypot(a.clientX - b.clientX, a.clientY - b.clientY);
  }

  function beginPointerTracking(event) {
    state.pointerStart = { clientX: event.clientX, clientY: event.clientY, time: performance.now() };
    state.pointerLast = { clientX: event.clientX, clientY: event.clientY, time: performance.now() };
    state.activePointerId = event.pointerId;
    try { stage.setPointerCapture(event.pointerId); } catch {}
  }

  function clearPointerTracking(trailDelay = 0) {
    // Release pointer capture so gestures and page scrolling resume after a save.
    const capturedPointer = state.activePointerId;
    if (capturedPointer != null) {
      try { if (stage.hasPointerCapture?.(capturedPointer)) stage.releasePointerCapture(capturedPointer); } catch {}
    }
    cancelCentreHold();
    state.pointerStart = null;
    state.pointerLast = null;
    state.activePointerId = null;
    state.aimPointerActive = false;
    state.aimDragMoved = false;
    state.aimFromPitch = false;
    hidePitchPointer();
    stage.classList.remove("is-drag-aiming");
    hideSwipeTrail(trailDelay);
  }

  function isCentreSavePoint(point) {
    return Boolean(point) && Math.abs(point.x - .5) <= .18;
  }

  function cancelCentreHold() {
    window.clearTimeout(state.centreHoldTimer);
    state.centreHoldTimer = 0;
    state.centreHoldPoint = null;
  }

  function beginCentreHold(point) {
    cancelCentreHold();
    if (state.phase !== "save" || !state.reactionOpen || state.userDive || !isCentreSavePoint(point)) return;
    state.centreHoldPoint = { x: .5, y: clamp(point.y, .08, .92) };
    state.centreHoldTimer = window.setTimeout(() => {
      if (state.phase !== "save" || !state.reactionOpen || state.userDive || !state.centreHoldPoint) return;
      const holdPoint = { ...state.centreHoldPoint };
      state.centreHoldTimer = 0;
      state.centreHoldPoint = null;
      takeUserDive(holdPoint, "centre-hold");
      haptic(12);
    }, reducedMotion() ? 90 : 170);
  }

  function swipeGoalPoint(start,current,fallbackPoint){
    if(!start||!current)return fallbackPoint;
    const dx=(current.clientX-start.clientX)/Math.max(1,stage.clientWidth);
    const dy=(current.clientY-start.clientY)/Math.max(1,stage.clientHeight);
    if(Math.hypot(dx,dy)<.018)return fallbackPoint;
    const gainX=isMobilePenalty()?3.15:2.85,gainY=isMobilePenalty()?2.75:2.5;
    return{x:clamp(.5+dx*gainX,.025,.975),y:clamp(.56+dy*gainY,.04,.96)};
  }

  function aimPointForPointer(point, touchLike) {
    // Old mobile code always subtracted .075 from Y for a thumb offset.
    // At the bottom of the goal that made the lowest 7.5% unreachable.
    // The thumb halo now gives visual clearance without changing the target.
    return { x: point.x, y: clamp(point.y, -AIM_MARGIN, .995) };
  }

  // Follow the physical pointer at turf level, independently of goal targeting.
  // Only one CSS transform is committed per animation frame, even on 120Hz mice.
  let pitchPointerFrame = 0;
  let pendingPitchPointer = null;
  function hidePitchPointer() {
    pendingPitchPointer = null;
    if (pitchPointerFrame) window.cancelAnimationFrame(pitchPointerFrame);
    pitchPointerFrame = 0;
    if (pitchPointer) pitchPointer.hidden = true;
    stage.classList.remove("pointer-touch");
  }
  function movePitchPointer(event, overGoal = false, touchLike = false) {
    if (!pitchPointer) return;
    if (touchLike && !state.aimPointerActive) {
      hidePitchPointer();
      return;
    }
    pitchPointer.classList.toggle("over-goal", overGoal);
    const rect = stage.getBoundingClientRect();
    if (!rect.width || !rect.height) return;
    // Keep the entire halo visible even when a finger reaches the turf edge.
    const gutter = touchLike ? 22 : 12;
    pendingPitchPointer = {
      x: clamp(event.clientX - rect.left, gutter, rect.width - gutter),
      y: clamp(event.clientY - rect.top, gutter, rect.height - gutter),
    };
    if (pitchPointerFrame) return;
    pitchPointerFrame = window.requestAnimationFrame(() => {
      pitchPointerFrame = 0;
      if (!pendingPitchPointer || !pitchPointer) return;
      const p = pendingPitchPointer;
      pitchPointer.style.transform = `translate3d(${p.x.toFixed(2)}px,${p.y.toFixed(2)}px,0) translate(-50%,-50%)`;
      pitchPointer.hidden = false;
    });
  }

  // Let supporters begin a genuine kick by dragging from the ball/approach
  // area, as well as by dragging directly over the goal mouth.
  function isKickStart(event) {
    const p = eventStagePoint(event);
    // The whole grass below the line is valid, not just a narrow strip in
    // front of the ball. UI controls are excluded by the event handler.
    return p.sy >= Math.max(.515, goalBox.top + goalBox.height + .025) && p.sy <= 1;
  }

  function swipeShotTarget(start, current) {
    if (!start || !current) return null;
    const h = Math.max(1, stage.clientHeight);
    const w = Math.max(1, stage.clientWidth);
    const upward = start.clientY - current.clientY;
    const minimumUpward = Math.max(12, h * .026);
    // A tap, sideways swipe or downward swipe must not fire an accidental kick.
    if (upward < minimumUpward) return null;
    const dx = current.clientX - start.clientX;
    const rect = stage.getBoundingClientRect();
    const startSideBias = clamp((start.clientX - rect.left) / w - .5, -.5, .5);
    return {
      x: clamp(.5 + startSideBias * .18 + dx / (w * .34), -AIM_MARGIN, 1 + AIM_MARGIN),
      // 12–20px up = grass-skimming penalty (~.97): previous formula
      // skipped the bottom 10% even at its shortest permissible gesture.
      // Longer upward flicks progressively select mid-height and top corner.
      y: clamp(.975 - clamp((upward - minimumUpward) / (h * .32), 0, 1) * .89,
        -AIM_MARGIN, .995)
    };
  }

  function pitchDragShotTarget(start, current, point, touchLike) {
    const swipe = swipeShotTarget(start, current);
    if (!swipe) return null;
    return point.inside ? aimPointForPointer(point, touchLike) : swipe;
  }

  window.addEventListener("pagehide", () => {
    if (state.collisionFrame) cancelAnimationFrame(state.collisionFrame);
    state.collisionFrame = 0;
    clearPointerTracking();
  });
  document.addEventListener("visibilitychange", () => {
    if (document.hidden) {
      if (state.collisionFrame) cancelAnimationFrame(state.collisionFrame);
      state.collisionFrame = 0;
      clearPointerTracking();
    }
  });

  stage.addEventListener("pointermove", (event) => {
    // Secondary mouse buttons are not gameplay gestures (hover still works).
    if (event.pointerType === "mouse" && (event.buttons & ~1)) return;
    const beforeWhistle = state.phase === "palace-prewhistle";
    const afterWhistle = state.phase === "palace-run";
    const saving = state.phase === "save";
    if (state.phase !== "albion-aim" && !saving && !beforeWhistle && !afterWhistle) return;
    const touchLike = event.pointerType === "touch" || event.pointerType === "pen";
    if (touchLike && (event.isPrimary === false || (state.activePointerId != null && state.activePointerId !== event.pointerId))) return;
    const point = eventGoalPoint(event, AIM_MARGIN);
    if (state.phase === "albion-aim") {
      movePitchPointer(event, point.inside, touchLike);
      if (state.aimPointerActive || event.pointerType === "mouse") {
        // An unrestricted cursor follows the grass, but the shot target
        // moves only when the pointer is in (or just over) the goal mouth.
        const target = state.aimFromPitch
          ? pitchDragShotTarget(state.pointerStart, event, point, touchLike)
          : point.inside ? aimPointForPointer(point, touchLike) : null;
        if (target) setReticle(target.x, target.y, true);
        if (state.pointerStart && pointerDistance(state.pointerStart, event) > 5) state.aimDragMoved = true;
        if (state.aimPointerActive) event.preventDefault();
      }
      return;
    }
    // Hover is enough to shuffle, but ONLY sideways and ONLY before whistle.
    if (beforeWhistle) {
      shuffleKeeperOnLine(eventStagePoint(event));
      if (event.pointerType === "mouse") state.mouseSaveAnchor = { clientX: event.clientX, clientY: event.clientY };
      return;
    }
    // After the whistle a deliberate mouse move (no click necessary) makes the
    // keeper dive towards the direction of travel; tiny movements are ignored.
    if (event.pointerType === "mouse" && !state.pendingDive && !state.userDive &&
        (afterWhistle || (saving && state.reactionOpen))) {
      if (!state.mouseSaveAnchor) state.mouseSaveAnchor = { clientX: event.clientX, clientY: event.clientY };
      else {
        const dx = event.clientX - state.mouseSaveAnchor.clientX;
        const dy = event.clientY - state.mouseSaveAnchor.clientY;
        const threshold = Math.max(16, stage.clientWidth * .018);
        if (Math.hypot(dx, dy) >= threshold) {
          const target = {
            x: clamp(.5 + Math.sign(dx) * Math.max(.24, Math.abs(dx) / Math.max(1, stage.clientWidth) * 2.6), .07, .93),
            y: clamp(.55 + dy / Math.max(1, stage.clientHeight) * 1.25, .13, .88)
          };
          if (afterWhistle) queueEarlyDive(target, "mouse-direction");
          else takeUserDive(target, "mouse-direction");
          clearPointerTracking();
          return;
        }
      }
    }
    if (!state.pointerStart || (touchLike && state.activePointerId !== event.pointerId)) return;
    const nowPoint = { clientX: event.clientX, clientY: event.clientY, time: performance.now() };
    const distance = pointerDistance(state.pointerStart, nowPoint);
    if (distance > Math.max(10, stage.clientWidth * .018)) cancelCentreHold();
    const mappedPoint = touchLike ? swipeGoalPoint(state.pointerStart, nowPoint, mobileTapGoalPoint(event)) : mobileTapGoalPoint(event);
    state.pointerLast = nowPoint;
    if (touchLike) showSwipeTrail(state.pointerStart, nowPoint);
    if (saving) previewKeeper(mappedPoint);
    if (afterWhistle) {
      event.preventDefault();
      const threshold = touchLike ? Math.max(18, stage.clientWidth * .035) : Math.max(10, stage.clientWidth * .018);
      if (distance >= threshold && !state.pendingDive) {
        queueEarlyDive(mappedPoint, touchLike ? "post-whistle-swipe" : "post-whistle-flick");
        clearPointerTracking(touchLike ? 180 : 0);
      }
      return;
    }
    if (!saving || !state.reactionOpen || state.userDive) return;
    const threshold = touchLike ? Math.max(18, stage.clientWidth * .035) : Math.max(10, stage.clientWidth * .018);
    if (distance >= threshold) {
      event.preventDefault();
      takeUserDive(mappedPoint, touchLike ? "swipe" : "mouse-flick");
      if (touchLike) haptic(12);
      clearPointerTracking(touchLike ? 180 : 0);
    }
  }, { passive: false });

  stage.addEventListener("pointerdown", (event) => {
    if (event.isPrimary === false || (event.pointerType === "mouse" && event.button !== 0)) return;
    if (event.target.closest?.("button, a, input, select, textarea, [role=button], .pre-whistle-controls")) return;
    unlockAudio();
    const touchLike = event.pointerType === "touch" || event.pointerType === "pen";
    const point = eventGoalPoint(event, touchLike ? AIM_MARGIN : AIM_MARGIN);
    const savingPhase = state.phase === "save";
    if (state.phase === "palace-prewhistle") {
      if (touchLike) {
        event.preventDefault();
        beginPointerTracking(event);
        shuffleKeeperOnLine(eventStagePoint(event));
      }
      return; // Before whistle: no button can dive.
    }
    if (state.phase === "albion-aim" && !point.inside && !isKickStart(event)) return;
    if (!savingPhase && state.phase !== "albion-aim") {
      if (state.phase === "palace-run") {
        event.preventDefault();
        beginPointerTracking(event);
        const earlyPoint = mobileTapGoalPoint(event);
        $("stageInstruction").textContent = "Whistle sounded — move, swipe or click to dive";
        setStatus("Read the taker", "Move, click or swipe to make a save after the whistle.");
        if (!touchLike && !state.pendingDive && !isCentreSavePoint(earlyPoint)) {
          queueEarlyDive(earlyPoint, "early-click");
          clearPointerTracking();
        }
      }
      return;
    }
    event.preventDefault();
    beginPointerTracking(event);

    if (state.phase === "albion-aim") {
      state.aimPointerActive = true;
      state.aimDragMoved = false;
      state.aimFromPitch = !point.inside;
      stage.classList.add("is-drag-aiming");
      stage.classList.toggle("pointer-touch", touchLike);
      movePitchPointer(event, point.inside, touchLike);
      if (point.inside) {
        const aimPoint = aimPointForPointer(point, touchLike);
        setReticle(aimPoint.x, aimPoint.y);
        $("stageInstruction").textContent = "Release to shoot";
      } else {
        $("stageInstruction").textContent = "Swipe upwards from the grass to shoot";
      }
    } else {
      const tapPoint = mobileTapGoalPoint(event);
      previewKeeper(tapPoint);
      if (state.reactionOpen && isCentreSavePoint(tapPoint)) beginCentreHold(tapPoint);
    }
  }, { passive: false });

  stage.addEventListener("pointerup", (event) => {
    if (event.target.closest?.(".pre-whistle-controls")) return;
    const hadTracking = Boolean(state.pointerStart);
    const touchLike = event.pointerType === "touch" || event.pointerType === "pen";
    // A release alone cannot commit a save, and only the active pointer may finish a gesture.
    if (event.isPrimary === false || !hadTracking || state.activePointerId !== event.pointerId ||
        (event.pointerType === "mouse" && event.button !== 0)) return;
    const point = eventGoalPoint(event, AIM_MARGIN);
    const distance = pointerDistance(state.pointerStart, event);
    const fallbackPoint = mobileTapGoalPoint(event);
    const saveThreshold = touchLike ? Math.max(18, stage.clientWidth * .035) : Math.max(10, stage.clientWidth * .018);
    const swipePoint = touchLike && distance >= saveThreshold
      ? swipeGoalPoint(state.pointerStart, event, fallbackPoint)
      : fallbackPoint;

    if (state.phase === "albion-aim" && state.aimPointerActive) {
      event.preventDefault();
      const startedOnPitch = state.aimFromPitch;
      const minimumDrag = touchLike ? Math.max(8, stage.clientWidth * AIM_DRAG_TOUCH_RATIO) : AIM_DRAG_MOUSE_PX;
      const target = startedOnPitch
        ? pitchDragShotTarget(state.pointerStart, event, point, touchLike)
        : aimPointForPointer(point, touchLike);
      if (distance < minimumDrag || !target) {
        clearPointerTracking();
        $("stageInstruction").textContent = startedOnPitch
          ? "Swipe upwards from the grass to shoot"
          : "Drag slightly, then release to shoot";
        setStatus("Choose your shot", startedOnPitch
          ? "Swipe upwards from anywhere on the grass. The direction chooses the corner and height."
          : "Make a short deliberate drag to take the penalty.");
        return;
      }
      setReticle(target.x, target.y, true);
      const shot = { ...state.aim };
      state.aimGesture = captureAimGesture(state.pointerStart, { clientX:event.clientX, clientY:event.clientY, time:performance.now() });
      clearPointerTracking();
      takeAlbionPenalty(shot);
      return;
    }
    if (state.phase === "palace-prewhistle") {
      if (hadTracking) clearPointerTracking();
      return; // A shuffle can never turn into a dive when released.
    }
    if (state.phase === "palace-run") {
      event.preventDefault();
      if (!state.pendingDive && hadTracking) {
        if (distance >= saveThreshold) queueEarlyDive(swipePoint, touchLike ? "early-swipe" : "early-mouse-flick");
        else if (!isCentreSavePoint(fallbackPoint) && distance < Math.max(8, saveThreshold * .45)) queueEarlyDive(fallbackPoint, touchLike ? "early-tap" : "early-click");
        else {
          $("stageInstruction").textContent = "Holding centre — wait for React now";
          setStatus("Holding position", "No early commitment. Stay still for a central shot or react at contact.");
        }
      }
    } else if (state.phase === "save" && state.reactionOpen && !state.userDive) {
      event.preventDefault();
      cancelCentreHold();
      if (touchLike && distance >= saveThreshold) {
        takeUserDive(swipePoint, "swipe");
        haptic(12);
      } else if (!touchLike && distance >= saveThreshold) {
        takeUserDive(swipePoint, "mouse-flick");
      } else if (!isCentreSavePoint(fallbackPoint) && distance < Math.max(8, saveThreshold * .45)) {
        takeUserDive(fallbackPoint, touchLike ? "tap" : "click");
        if (touchLike) haptic(12);
      } else if (distance > 0 && distance < saveThreshold) {
        $("stageInstruction").textContent = "Swipe further, or stay still for centre";
        setStatus("No side committed", "A short uncertain swipe is ignored. Staying still keeps Verbruggen central.");
      } else if (isCentreSavePoint(fallbackPoint)) {
        $("stageInstruction").textContent = "Stay still for centre";
        setStatus("Holding centre", "No input is needed for a central body save.");
      }
    }
    const cancelledAim = state.phase === "albion-aim" && state.aimPointerActive;
    if (hadTracking) clearPointerTracking(touchLike && !cancelledAim ? 180 : 0);
    if (cancelledAim) $("stageInstruction").textContent = "Drag to aim, release to shoot";
  }, { passive: false });

  const cancelTrackedPointer = (event) => {
    if (state.activePointerId == null || state.activePointerId !== event.pointerId) return;
    const cancelledAim = state.phase === "albion-aim" && state.aimPointerActive;
    clearPointerTracking();
    if (cancelledAim) $("stageInstruction").textContent = "Drag to aim, release to shoot";
  };
  stage.addEventListener("pointercancel", cancelTrackedPointer);
  stage.addEventListener("lostpointercapture", cancelTrackedPointer);
  stage.addEventListener("pointerleave", (event) => {
    if (event.pointerType === "mouse" && state.phase === "albion-aim" && !state.aimPointerActive) hidePitchPointer();
    if (event.pointerType === "mouse" && state.phase !== "save" && !state.aimPointerActive) {
      clearPointerTracking();
      if (state.phase === "palace-prewhistle" || state.phase === "palace-run") state.mouseSaveAnchor = null;
    }
  });

  // Fallback for older browsers without Pointer Events.
  let fallbackTouchStart = null;
  let fallbackTouchFromPitch = false;
  stage.addEventListener("touchstart", (event) => {
    if (event.target.closest?.("button, a, input, select, textarea, [role=button], .pre-whistle-controls")) return;
    if (window.PointerEvent) return;
    const savingPhase = state.phase === "save";
    const earlySavingPhase = state.phase === "palace-prewhistle" || state.phase === "palace-run";
    if (state.phase !== "albion-aim" && !savingPhase && !earlySavingPhase) return;
    const touch = event.touches[0];
    if (!touch) return;
    const point = eventGoalPoint(touch, AIM_MARGIN);
    if (state.phase === "albion-aim" && !point.inside && !isKickStart(touch)) return;
    fallbackTouchStart = { clientX: touch.clientX, clientY: touch.clientY, time: performance.now() };
    fallbackTouchFromPitch = state.phase === "albion-aim" && !point.inside;
    stage.classList.toggle("pointer-touch", state.phase === "albion-aim");
    if (state.phase === "albion-aim") {
      if (point.inside) setReticle(point.x, point.y);
      else $("stageInstruction").textContent = "Swipe upwards from the grass to shoot";
      movePitchPointer(touch, point.inside);
    }
    else {
      const tapPoint = mobileTapGoalPoint(touch);
      if (state.reactionOpen && isCentreSavePoint(tapPoint)) beginCentreHold(tapPoint);
      if (earlySavingPhase) {
        $("stageInstruction").textContent = "Swipe to shuffle only — no dive before whistle";
        setStatus("Keeper ready", state.phase === "palace-prewhistle" ? "Shuffle along the line; no early diving." : "Whistle sounded; swipe to save or hold centre.");
      }
    }
    event.preventDefault();
  }, { passive: false });

  stage.addEventListener("touchmove", (event) => {
    if (window.PointerEvent || !fallbackTouchStart) return;
    const touch = event.touches[0];
    if (!touch) return;
    event.preventDefault();
    const point = eventGoalPoint(touch, AIM_MARGIN);
    if (state.phase === "albion-aim") {
      const target = fallbackTouchFromPitch
        ? pitchDragShotTarget(fallbackTouchStart, touch, point, true)
        : point.inside ? aimPointForPointer(point, true) : null;
      if (target) setReticle(target.x, target.y, true);
      movePitchPointer(touch, point.inside);
    }
    else if (state.phase === "save" && state.reactionOpen && !state.userDive) {
      const distance = Math.hypot(touch.clientX - fallbackTouchStart.clientX, touch.clientY - fallbackTouchStart.clientY);
      if (distance > 10) cancelCentreHold();
      const mapped = distance >= 18 ? swipeGoalPoint(fallbackTouchStart, touch, mobileTapGoalPoint(touch)) : mobileTapGoalPoint(touch);
      previewKeeper(mapped);
      if (distance >= 18) takeUserDive(mapped, "swipe");
    } else if (state.phase === "palace-prewhistle") {
      shuffleKeeperOnLine(eventStagePoint(touch));
    } else if (state.phase === "palace-run" && !state.pendingDive) {
      const distance = Math.hypot(touch.clientX - fallbackTouchStart.clientX, touch.clientY - fallbackTouchStart.clientY);
      const mapped = distance >= 18 ? swipeGoalPoint(fallbackTouchStart, touch, mobileTapGoalPoint(touch)) : mobileTapGoalPoint(touch);
      if (distance >= 18) queueEarlyDive(mapped, "post-whistle-swipe");
    }
  }, { passive: false });

  stage.addEventListener("touchend", (event) => {
    if (window.PointerEvent || !fallbackTouchStart) return;
    const touch = event.changedTouches[0];
    if (touch) {
      const point = eventGoalPoint(touch, AIM_MARGIN);
      const distance = Math.hypot(touch.clientX - fallbackTouchStart.clientX, touch.clientY - fallbackTouchStart.clientY);
      const mapped = distance > 18 ? swipeGoalPoint(fallbackTouchStart, touch, mobileTapGoalPoint(touch)) : mobileTapGoalPoint(touch);
      if (state.phase === "albion-aim") {
        const target = fallbackTouchFromPitch
          ? pitchDragShotTarget(fallbackTouchStart, touch, point, true)
          : aimPointForPointer(point, true);
        const minimumDrag = Math.max(8, stage.clientWidth * AIM_DRAG_TOUCH_RATIO);
        if (distance >= minimumDrag && target) {
          setReticle(target.x, target.y, true);
          state.aimGesture = captureAimGesture(fallbackTouchStart, { clientX:touch.clientX, clientY:touch.clientY, time:performance.now() });
          takeAlbionPenalty({ ...state.aim });
        } else {
          $("stageInstruction").textContent = "Swipe upwards or drag to aim";
          setStatus("Choose your shot", "Aim at the goal or swipe upwards from the grass.");
        }
      } else if (state.phase === "save" && state.reactionOpen && !state.userDive) {
        cancelCentreHold();
        if (distance >= 18) takeUserDive(mapped, "swipe");
        else if (!isCentreSavePoint(mapped) && distance < 8) takeUserDive(mapped, "tap");
        else {
          $("stageInstruction").textContent = isCentreSavePoint(mapped) ? "Press and hold centre" : "Swipe further to commit";
          setStatus("No save committed", "Short uncertain movement is ignored.");
        }
      } else if (state.phase === "palace-prewhistle") {
        shuffleKeeperOnLine(eventStagePoint(touch));
      } else if (state.phase === "palace-run" && !state.pendingDive) {
        if (distance >= 18) queueEarlyDive(mapped, "post-whistle-swipe");
        else if (!isCentreSavePoint(mapped) && distance < 8) queueEarlyDive(mapped, "post-whistle-tap");
        else {
          $("stageInstruction").textContent = "Holding centre — react at ball contact";
          setStatus("Holding position", "No early commitment. You can still react later.");
        }
      }
    }
    cancelCentreHold();
    fallbackTouchStart = null;
    fallbackTouchFromPitch = false;
    hidePitchPointer();
    hideSwipeTrail();
  }, { passive: false });

  stage.addEventListener("touchcancel", () => {
    if (window.PointerEvent || !fallbackTouchStart) return;
    fallbackTouchStart = null;
    fallbackTouchFromPitch = false;
    cancelCentreHold();
    hidePitchPointer();
    hideSwipeTrail();
    if (state.phase === "albion-aim") $("stageInstruction").textContent = "Swipe upwards or drag to aim";
  });

  stage.addEventListener("keydown", (event) => {
    // Let Ready and other controls handle their own native activation keys.
    if (event.target !== stage) return;
    // Held keys can continue moving during aim/shuffle, but cannot trigger a new action.
    const activationKey = event.key === "Enter" || event.key === " " || event.key.toLowerCase() === "p";
    const saveKey = /^Arrow(?:Left|Right|Up|Down)$|^[1-9]$/.test(event.key);
    if (event.repeat && (activationKey || (saveKey && ["save", "palace-run"].includes(state.phase)))) {
      event.preventDefault();
      return;
    }
    const step = event.shiftKey ? 0.06 : 0.025;
    let handled = true;
    if (state.phase === "palace-prewhistle" && (event.key === "ArrowLeft" || event.key === "ArrowRight")) {
      const current = ((Number.parseFloat(keeper.style.left) || 50) / 100 - .5) / Math.max(.001, goalBox.width * .46) / 2 + .5;
      shuffleKeeperOnLine({ x: clamp(current + (event.key === "ArrowLeft" ? -.08 : .08), 0, 1) });
    }
    else if (["save","palace-run"].includes(state.phase) && ["ArrowLeft","ArrowRight","ArrowUp","ArrowDown"].includes(event.key)) {
      const aim={x:event.key==="ArrowLeft"?.17:event.key==="ArrowRight"?.83:.5,y:event.key==="ArrowUp"?.18:event.key==="ArrowDown"?.82:.53};
      if(state.phase==="save") takeUserDive(aim,"keyboard-direction");
      else queueEarlyDive(aim,"keyboard-direction");
    }
    else if (state.phase === "albion-aim" && event.key === "ArrowLeft") setReticle(state.aim.x - step, state.aim.y);
    else if (state.phase === "albion-aim" && event.key === "ArrowRight") setReticle(state.aim.x + step, state.aim.y);
    else if (state.phase === "albion-aim" && event.key === "ArrowUp") setReticle(state.aim.x, state.aim.y - step);
    else if (state.phase === "albion-aim" && event.key === "ArrowDown") setReticle(state.aim.x, state.aim.y + step);
    else if (["save","palace-run"].includes(state.phase) && ["1","2","3","4","5","6","7","8","9"].includes(event.key)) {
      const n=Number(event.key)-1, col=n%3, row=2-Math.floor(n/3);
      const point={x:[.17,.5,.83][col],y:[.18,.5,.82][row]};
      if (state.phase === "save") takeUserDive(point,"keyboard-zone");
      else queueEarlyDive(point,"early-keyboard");
    } else if (event.key === "Enter" || event.key === " ") {
      if(state.phase==="albion-aim"){state.aimGesture={distance:0,duration:0,speed:.42};takeAlbionPenalty({...state.aim});}
      else if (state.phase === "save") takeUserDive({ ...state.aim }, "keyboard");
      else if (state.phase === "palace-ready") beginPalacePenalty();
    } else if (event.key.toLowerCase() === "p" && state.phase === "albion-aim" && !panenka?.closest(".shot-style-controls")?.hasAttribute("hidden")) setShotStyle(state.shotStyle === "panenka" ? "normal" : "panenka");
    else handled = false;
    if (handled) event.preventDefault();
  });


  // r27: unlock mobile Web Audio on the first genuine user gesture, before any whistle is requested.
  const primePenaltyAudio = () => {
    if (state.sound) unlockAudio();
  };
  document.addEventListener("pointerdown", primePenaltyAudio, { capture: true, once: true, passive: true });
  document.addEventListener("touchstart", primePenaltyAudio, { capture: true, once: true, passive: true });

  panenka?.addEventListener("click",()=>{if(state.phase!=="albion-aim")return;setShotStyle(state.shotStyle==="panenka"?"normal":"panenka")});
  if (tutorial && localStorage.getItem("albionShootoutTutorial") !== "done") tutorial.hidden = false;
  tutorialDismiss?.addEventListener("click", () => { if (tutorial) tutorial.hidden = true; localStorage.setItem("albionShootoutTutorial", "done"); });
  shootoutMenu?.addEventListener("click", (event) => {
    const action = event.target.closest("[data-shootout-menu-action]")?.dataset.shootoutMenuAction;
    if (!action) return;
    if (action === "sound") soundButton.click();
    if (action === "restart") resetGame();
    if (action === "fullscreen") $("fullscreenShootout")?.click();
    shootoutMenu.removeAttribute("open");
  });

  readyButton.addEventListener("click", () => { unlockAudio(); beginPalacePenalty(); });

  // Mobile fallback for reliably picking the lowest 5% of the goal.
  // A deliberate button press shoots at the bottom corner regardless of
  // where Safari locates the player's finger or how it handles scrolling.
  if (lowShotControls) lowShotControls.addEventListener("click", (event) => {
    const button = event.target.closest?.("button[data-low-shot]");
    if (!button || state.phase !== "albion-aim" || state.locked || state.finished || !mobilePenaltyLayout()) return;
    event.preventDefault();
    unlockAudio();
    const targets = { left: .095, centre: .5, right: .905 };
    const x = targets[button.dataset.lowShot];
    if (!Number.isFinite(x)) return;
    const target = { x, y: .975 };
    setShotStyle("normal"); // A low button must never trigger an old Panenka choice.
    setReticle(target.x, target.y);
    state.aimGesture = { distance: 30, duration: 420, speed: .3 };
    takeAlbionPenalty(target);
  });

  $("resetShootout").addEventListener("click", resetGame);
  function revealMappedShot(target) {
    const marker = target?.closest?.("[data-shot-side][data-shot-index]");
    if (!marker) return false;
    const side = marker.dataset.shotSide;
    const i = Number(marker.dataset.shotIndex);
    const shot = (side === "albion" ? state.albionShots : state.palaceShots)[i];
    const detail = summary.querySelector("#shootoutShotDetail");
    if (!shot || !detail) return false;
    const horizontal = shot.x < .35 ? "left" : shot.x > .65 ? "right" : "centre";
    const vertical = shot.y < .35 ? "high" : shot.y > .65 ? "low" : "middle";
    detail.textContent = (side === "albion" ? "Albion" : "Palace") + " kick " + (i+1) + " · " + (shot.name || "Taker") + " · " + shot.result + " · " + vertical + " " + horizontal + (shot.dive ? " · Verbruggen moved " + saveZoneName(shot.dive) : "") + (shot.saveType ? " · " + shot.saveType.toLowerCase() : "");
    return true;
  }
  summary.addEventListener("click", (event) => {
    if (event.target?.id === "retakeShootoutFinal") resetGame();
    else revealMappedShot(event.target);
  });
  summary.addEventListener("keydown", (event) => {
    if (["Enter"," "].includes(event.key) && revealMappedShot(event.target)) event.preventDefault();
  });



  window.addEventListener("albion:soundchange", (event) => {
    const detail = event.detail || {};
    state.sound = Boolean(detail.enabled);
    if (!state.sound) stopChant();
    chantAudio.volume = clamp(Number(detail.volume ?? .75), 0, 1) * .32;
    soundButton.textContent = state.sound ? "Sound on" : "Sound off";
    soundButton.setAttribute("aria-pressed", String(state.sound));
  });

  soundButton.addEventListener("click", () => {
    const turningOn = !state.sound;
    state.sound = turningOn;
    if (turningOn) unlockAudio();
    else stopChant();
    localStorage.setItem("albionSound", state.sound ? "on" : "off");
    window.dispatchEvent(new CustomEvent("albion:soundchange", { detail: { enabled: state.sound, volume: Number(localStorage.getItem("albionSoundVolume") || 75) / 100 } }));
    soundButton.textContent = state.sound ? "Sound on" : "Sound off";
    soundButton.setAttribute("aria-pressed", String(state.sound));
    if (state.sound) sound("kick");
  });

  const syncFullscreenButton = () => {
    const fallback = shootoutCard.classList.contains("fullscreen-fallback");
    const active = document.fullscreenElement === shootoutCard || fallback;
    $("fullscreenShootout").textContent = active ? "Exit full screen" : "Full-screen game";
    document.body.classList.toggle("shootout-fullscreen-open", active);
    window.setTimeout(positionKeeperOnLine, 80);
  };
  $("fullscreenShootout").addEventListener("click", async () => {
    try {
      if (document.fullscreenElement === shootoutCard) await document.exitFullscreen();
      else if (shootoutCard.classList.contains("fullscreen-fallback")) shootoutCard.classList.remove("fullscreen-fallback");
      else if (shootoutCard.requestFullscreen) await shootoutCard.requestFullscreen();
      else shootoutCard.classList.add("fullscreen-fallback");
    } catch { shootoutCard.classList.toggle("fullscreen-fallback"); }
    syncFullscreenButton();
  });
  document.addEventListener("fullscreenchange", syncFullscreenButton);
  document.addEventListener("keydown", (event) => {
    if (event.key === "Escape" && shootoutCard.classList.contains("fullscreen-fallback")) {
      shootoutCard.classList.remove("fullscreen-fallback");
      syncFullscreenButton();
      $("fullscreenShootout")?.focus({ preventScroll: true });
    }
  });

  shareButton.addEventListener("click", async () => {
    const text = shareButton.dataset.shareText || "I played Brighton v Palace in the Albion Fan Hub penalty shoot-out.";
    try {
      if (navigator.share) await navigator.share({ title: "Albion Fan Hub shoot-out", text });
      else if (navigator.clipboard) {
        await navigator.clipboard.writeText(text);
        shareButton.textContent = "Result copied";
        window.setTimeout(() => { shareButton.textContent = "Share result"; }, 1300);
      }
    } catch {
      shareButton.textContent = "Could not share · copy your score";
      window.setTimeout(() => { shareButton.textContent = "Share result"; }, 1800);
    }
  });


  soundButton.textContent = state.sound ? "Sound on" : "Sound off";
  soundButton.setAttribute("aria-pressed", String(state.sound));
  setShotStyle("normal");
  panenka?.closest(".shot-style-controls")?.setAttribute("hidden", "");
  setReticle(0.5, 0.5);
  renderRecord();

  const resizeObserver = typeof ResizeObserver === "function"
    ? new ResizeObserver(() => {
        if (!state.phase.includes("run") && state.phase !== "save") {
          positionKeeperOnLine(state.phase === "palace-prewhistle");
          if (state.phase.includes("prep") || state.phase === "albion-aim" || state.phase === "palace-ready" || state.phase === "palace-prewhistle")
            setTakerReadyPosition();
        }
        if (lowShotControls) lowShotControls.hidden = !(state.phase === "albion-aim" && mobilePenaltyLayout());
      })
    : null;
  resizeObserver?.observe(stage);
  let resizeTimer = 0;
  const resyncStage = () => {
    window.clearTimeout(resizeTimer);
    resizeTimer = window.setTimeout(() => {
      syncGoalBox();
      setReticle(state.aim.x, state.aim.y);
      if (!state.phase.includes("run") && state.phase !== "save") {
        positionKeeperOnLine(state.phase === "palace-prewhistle");
        if (state.phase.includes("prep") || state.phase === "albion-aim" || state.phase === "palace-ready" || state.phase === "palace-prewhistle")
          setTakerReadyPosition();
      }
    }, 90);
  };
  window.addEventListener("resize", resyncStage, { passive: true });
  window.addEventListener("orientationchange", resyncStage, { passive: true });

  // One scroll-frame observer controls floating UI; additional intersection
  // observers used conflicting thresholds and made controls flicker at the end
  // of the game on both desktop and mobile.

  // Mobile browsers can report an unreliable intersection ratio for a game taller than the viewport.
  // Keep floating controls away whenever any substantial part of the shoot-out is on screen.
  let visibilityFrame = 0;
  const syncShootoutVisibility = () => {
    visibilityFrame = 0;
    const rect = shootoutCard.getBoundingClientRect();
    const visible = rect.top < window.innerHeight * .92 && rect.bottom > window.innerHeight * .08;
    document.body.classList.toggle("shootout-in-view", visible);
  };
  const scheduleVisibilitySync = () => {
    if (!visibilityFrame) visibilityFrame = window.requestAnimationFrame(syncShootoutVisibility);
  };
  window.addEventListener("scroll", scheduleVisibilitySync, { passive: true });
  window.addEventListener("resize", scheduleVisibilitySync, { passive: true });


  window.requestAnimationFrame(() => {
    positionKeeperOnLine();
    syncShootoutVisibility();
    prepareAlbionKick();
  });
})();
