const firebaseConfig = {
    apiKey: "AIzaSyBfNuoS8Z0hL4yUZrk6R4-dXINCv9v_wAE",
    authDomain: "cue-5apr26.firebaseapp.com",
    databaseURL: "https://cue-5apr26-default-rtdb.firebaseio.com",
    projectId: "cue-5apr26",
    storageBucket: "cue-5apr26.firebasestorage.app",
    messagingSenderId: "545006876630",
    appId: "1:545006876630:web:cf1b6af846b0518a221677",
    measurementId: "G-LWL062MC4T"
};

firebase.initializeApp(firebaseConfig);
const db = firebase.database();

const slideLayers = [
    document.getElementById('slideLayerA'),
    document.getElementById('slideLayerB')
].filter(Boolean);
const layerTexts = slideLayers.map(l => l.querySelector('.slide-text'));
const layerRefs  = slideLayers.map(l => l.querySelector('.slide-reference'));
const layerAnims = [null, null];
let activeLayerIdx = 0;

const slideStyleState = {
    fontSize: '',
    textAlign: '',
    textColor: ''
};

function applyStyleToAllLayers() {
    layerTexts.forEach(el => {
        if (!el) return;
        if (slideStyleState.fontSize) el.style.fontSize = slideStyleState.fontSize;
        if (slideStyleState.textAlign) el.style.textAlign = slideStyleState.textAlign;
        if (slideStyleState.textColor) {
            el.style.background = 'none';
            el.style.webkitBackgroundClip = 'initial';
            el.style.backgroundClip = 'initial';
            el.style.color = slideStyleState.textColor;
        }
    });
}

function getEntranceSpec(animName) {
    switch (animName) {
        case 'slide-up':
            return {
                keyframes: [
                    { opacity: 0, transform: 'translateY(44px)' },
                    { opacity: 1, transform: 'translateY(0)' }
                ],
                options: { duration: 540, easing: 'cubic-bezier(0.22, 1, 0.36, 1)', fill: 'forwards' }
            };
        case 'slide-left':
            return {
                keyframes: [
                    { opacity: 0, transform: 'translateX(68px)' },
                    { opacity: 1, transform: 'translateX(0)' }
                ],
                options: { duration: 540, easing: 'cubic-bezier(0.22, 1, 0.36, 1)', fill: 'forwards' }
            };
        case 'zoom-in':
            return {
                keyframes: [
                    { opacity: 0, transform: 'scale(0.86)' },
                    { opacity: 1, transform: 'scale(1)' }
                ],
                options: { duration: 540, easing: 'cubic-bezier(0.22, 1, 0.36, 1)', fill: 'forwards' }
            };
        case 'blur-reveal':
            return {
                keyframes: [
                    { opacity: 0, filter: 'blur(16px)', transform: 'scale(1.04)' },
                    { opacity: 1, filter: 'blur(0px)', transform: 'scale(1)' }
                ],
                options: { duration: 680, easing: 'cubic-bezier(0.22, 1, 0.36, 1)', fill: 'forwards' }
            };
        case 'fade':
        default:
            return {
                keyframes: [
                    { opacity: 0 },
                    { opacity: 1 }
                ],
                options: { duration: 480, easing: 'cubic-bezier(0.25, 0.1, 0.25, 1)', fill: 'forwards' }
            };
    }
}

function animateLayerIn(layerIdx, animName) {
    const layer = slideLayers[layerIdx];
    if (!layer) return;
    if (layerAnims[layerIdx]) {
        try { layerAnims[layerIdx].cancel(); } catch (_) { /* ignore */ }
        layerAnims[layerIdx] = null;
    }
    const spec = getEntranceSpec(animName);
    layer.style.opacity = '0';
    layer.style.transform = 'none';
    layer.style.filter = 'none';
    const anim = layer.animate(spec.keyframes, spec.options);
    layerAnims[layerIdx] = anim;
    anim.onfinish = () => {
        if (layerAnims[layerIdx] !== anim) return;
        layer.style.opacity = '1';
        layer.style.transform = 'none';
        layer.style.filter = 'none';
    };
}

function animateLayerOut(layerIdx, clearTextWhenDone = true, onDone = null) {
    const layer = slideLayers[layerIdx];
    if (!layer) {
        if (onDone) onDone();
        return;
    }
    const computedOpacity = parseFloat(getComputedStyle(layer).opacity || '0');
    if (layerAnims[layerIdx]) {
        try { layerAnims[layerIdx].cancel(); } catch (_) { /* ignore */ }
        layerAnims[layerIdx] = null;
    }
    if (computedOpacity <= 0.02) {
        layer.style.opacity = '0';
        layer.style.transform = 'none';
        layer.style.filter = 'none';
        if (clearTextWhenDone) {
            if (layerTexts[layerIdx]) layerTexts[layerIdx].textContent = '';
            if (layerRefs[layerIdx]) {
                layerRefs[layerIdx].textContent = '';
                layerRefs[layerIdx].classList.add('hidden');
            }
        }
        if (onDone) onDone();
        return;
    }

    layer.style.opacity = String(computedOpacity);
    const anim = layer.animate(
        [
            { opacity: computedOpacity },
            { opacity: 0 }
        ],
        { duration: 340, easing: 'cubic-bezier(0.4, 0, 0.2, 1)', fill: 'forwards' }
    );
    layerAnims[layerIdx] = anim;
    anim.onfinish = () => {
        if (layerAnims[layerIdx] !== anim) return; // superseded by newer transition
        layer.style.opacity = '0';
        layer.style.transform = 'none';
        layer.style.filter = 'none';
        if (clearTextWhenDone) {
            if (layerTexts[layerIdx]) layerTexts[layerIdx].textContent = '';
            if (layerRefs[layerIdx]) {
                layerRefs[layerIdx].textContent = '';
                layerRefs[layerIdx].classList.add('hidden');
            }
        }
        if (onDone) onDone();
    };
}
const defaultOverlayEl  = document.getElementById('defaultOverlay');
const bgImageEl         = document.getElementById('bgImage');
const bgVideoEl         = document.getElementById('bgVideo');
const bgDimOverlayEl    = document.getElementById('bgDimOverlay');
const eventFxCanvas     = document.getElementById('eventFxCanvas');
const fxCtx             = eventFxCanvas ? eventFxCanvas.getContext('2d') : null;

// Countdown DOM elements
const countdownCorner     = document.getElementById('countdownCorner');
const cdCornerLabel       = document.getElementById('cdCornerLabel');
const cdCornerTime        = document.getElementById('cdCornerTime');
const countdownFullscreen = document.getElementById('countdownFullscreen');
const cdFsLabel           = document.getElementById('cdFsLabel');
const cdFsGrid            = document.getElementById('cdFsGrid');
const cdUnitDays          = document.getElementById('cdUnitDays');
const cdSepDays           = document.getElementById('cdSepDays');
const cdUnitHours         = document.getElementById('cdUnitHours');
const cdSepHours          = document.getElementById('cdSepHours');
const cdDays              = document.getElementById('cdDays');
const cdHours             = document.getElementById('cdHours');
const cdMins              = document.getElementById('cdMins');
const cdSecs              = document.getElementById('cdSecs');
const cdFsFinal           = document.getElementById('cdFsFinal');
const cdFsCelebration     = document.getElementById('cdFsCelebration');
const cdCelebrateTitle    = document.getElementById('cdCelebrateTitle');
const cdCelebrateSub      = document.getElementById('cdCelebrateSub');

let currentMotionType = null;
let activeLocalMedia = null;
let activeEventTheme = 'none';
let activeTextAnimation = 'fade';
let hideDefaultText = false;
let isSlideShowing = false;
let lastFinalSecond = null;
let celebrationTriggered = false;
let bgFadeTimerId = null;
let lastMediaKey = '';

let countdownConfig = {
    enabled: false,
    targetMs: new Date(new Date().getFullYear() + 1, 0, 1, 0, 0, 0).getTime(),
    mode: 'corner',
    title: 'புத்தாண்டு வரவேற்பு • Countdown to 2027',
    completeTitle: 'இனிய புத்தாண்டு நல்வாழ்த்துக்கள்!',
    completeSub: '2027 • தூய யோவான் ஆலயம்'
};

const seenCommandKeys = new Set();
const seenCommandQueue = [];
let currentDisplayedContent = '';
let currentDisplayedReference = '';

function markCommandSeen(key) {
    if (seenCommandKeys.has(key)) return false;
    seenCommandKeys.add(key);
    seenCommandQueue.push(key);
    if (seenCommandQueue.length > 30) {
        const oldest = seenCommandQueue.shift();
        seenCommandKeys.delete(oldest);
    }
    return true;
}

function handleCommand(data) {
    if (!data || !data.action) return;

    // Deduplicate identical commands arriving via BOTH BroadcastChannel (0ms) and Firebase echo (~300ms)
    // Uses exact action:timestamp key so commands from other devices with clock skew still execute!
    const ts = Number(data.timestamp || 0);
    if (ts > 0) {
        const key = `${data.action}:${ts}`;
        if (!markCommandSeen(key)) return;
    }

    if (data.action === 'show_slide') {
        showSlide(data.content, data.reference || '');
    } else if (data.action === 'clear_slide') {
        clearSlide();
    } else if (data.action === 'change_font_size') {
        slideStyleState.fontSize = data.size;
        applyStyleToAllLayers();
    } else if (data.action === 'update_settings') {
        applySettings(data.settings || data);
    } else if (data.action === 'trigger_fx') {
        // Ignore stale FX commands when reloading projector later
        if (!ts || Date.now() - ts < 5000) {
            triggerEventFX(data.fx || 'fireworks');
        }
    }
}

// Optional BroadcastChannel for direct zero-latency sync from same-browser Admin Portal
if (typeof BroadcastChannel !== 'undefined') {
    const liveSyncChannel = new BroadcastChannel('cue_live_sync');
    liveSyncChannel.onmessage = (event) => handleCommand(event.data);

    const localMediaChannel = new BroadcastChannel('cue_local_media');
    localMediaChannel.onmessage = (event) => {
        const msg = event.data;
        if (!msg) return;
        if (msg.hideDefaultText !== undefined) {
            hideDefaultText = Boolean(msg.hideDefaultText);
            syncDefaultOverlayVisibility();
        }
        if (msg.type === 'none' || !msg.objectUrl) {
            activeLocalMedia = null;
            applyBackgroundMedia({
                type: 'none',
                src: '',
                dim: msg.dim ?? 45,
                blur: msg.blur ?? 0,
                loop: msg.loop ?? true,
                mute: msg.mute ?? true
            });
        } else {
            activeLocalMedia = msg;
            applyBackgroundMedia({
                type: msg.type,
                src: msg.objectUrl,
                dim: msg.dim ?? 45,
                blur: msg.blur ?? 0,
                loop: msg.loop ?? true,
                mute: msg.mute ?? true
            });
        }
    };
}

// Listen to Firebase database commands (deduplicated against BroadcastChannel in handleCommand)
db.ref('projectorCommand').on('value', (snapshot) => {
    handleCommand(snapshot.val());
});

// Listen to persistent settings changes
db.ref('projectorSettings').on('value', (snapshot) => {
    const settings = snapshot.val();
    if (settings) {
        applySettings(settings);
    }
});

function syncDefaultOverlayVisibility() {
    if (!defaultOverlayEl) return;
    const shouldHide = isSlideShowing || hideDefaultText || (countdownConfig.enabled && countdownConfig.mode === 'fullscreen');
    defaultOverlayEl.classList.toggle('hidden', shouldHide);
}

function replayDefaultScreenEntrance() {
    if (!defaultOverlayEl) return;
    defaultOverlayEl.classList.remove('fx-entering');
    void defaultOverlayEl.offsetWidth; // trigger reflow
    defaultOverlayEl.classList.add('fx-entering');
}

function showSlide(content, reference = '') {
    const nextContent = content || '';
    const nextRef = reference || '';

    // Skip redundant replay if this exact slide & reference are already live on screen
    if (isSlideShowing && nextContent === currentDisplayedContent && nextRef === currentDisplayedReference) {
        return;
    }

    const prevIdx = activeLayerIdx;
    const nextIdx = (prevIdx + 1) % slideLayers.length;
    const wasShowing = isSlideShowing;

    isSlideShowing = true;
    currentDisplayedContent = nextContent;
    currentDisplayedReference = nextRef;
    syncDefaultOverlayVisibility();

    // Populate incoming layer first
    const inText = layerTexts[nextIdx];
    const inRef = layerRefs[nextIdx];
    if (inText) {
        inText.textContent = nextContent;
    }
    if (inRef) {
        if (nextRef) {
            inRef.textContent = nextRef;
            inRef.classList.remove('hidden');
        } else {
            inRef.textContent = '';
            inRef.classList.add('hidden');
        }
    }
    applyStyleToAllLayers();

    // Smooth true crossfade: fade OUT previous layer simultaneously while incoming layer enters!
    if (wasShowing) {
        animateLayerOut(prevIdx, true);
    }
    activeLayerIdx = nextIdx;
    animateLayerIn(nextIdx, activeTextAnimation || 'fade');

    renderCountdownUI();
}

function clearSlide() {
    if (!isSlideShowing) {
        renderCountdownUI();
        return;
    }
    isSlideShowing = false;
    currentDisplayedContent = '';
    currentDisplayedReference = '';

    const outIdx = activeLayerIdx;
    const otherIdx = (outIdx + 1) % slideLayers.length;
    animateLayerOut(otherIdx, true);
    animateLayerOut(outIdx, true, () => {
        if (isSlideShowing) return;
        syncDefaultOverlayVisibility();
        if (!hideDefaultText && !(countdownConfig.enabled && countdownConfig.mode === 'fullscreen') && activeEventTheme !== 'none') {
            replayDefaultScreenEntrance();
        }
    });

    renderCountdownUI();
}

function applyBackgroundMedia({ type = 'none', src = '', dim = 45, blur = 0, loop = true, mute = true }) {
    const isMediaActive = type !== 'none' && Boolean(src);
    const mediaKey = isMediaActive ? `${type}::${src}` : 'none';

    if (bgImageEl && bgVideoEl) {
        if (mediaKey === lastMediaKey) {
            // Same media already active — update dim/blur/loop/mute smoothly without re-fading
            if (type === 'image' && isMediaActive) {
                bgImageEl.style.filter = blur > 0 ? `blur(${blur}px)` : 'none';
            } else if (type === 'video' && isMediaActive) {
                bgVideoEl.loop = Boolean(loop);
                bgVideoEl.muted = Boolean(mute);
                bgVideoEl.style.filter = blur > 0 ? `blur(${blur}px)` : 'none';
            }
        } else {
            lastMediaKey = mediaKey;
            if (bgFadeTimerId) {
                clearTimeout(bgFadeTimerId);
                bgFadeTimerId = null;
            }

            if (type === 'image' && isMediaActive) {
                bgVideoEl.classList.remove('is-visible');
                bgImageEl.classList.remove('is-visible');
                bgImageEl.style.filter = blur > 0 ? `blur(${blur}px)` : 'none';
                bgImageEl.classList.remove('hidden');

                const revealImg = () => {
                    requestAnimationFrame(() => bgImageEl.classList.add('is-visible'));
                };
                bgImageEl.onload = revealImg;
                if (bgImageEl.getAttribute('src') === src && bgImageEl.complete) {
                    revealImg();
                } else {
                    bgImageEl.src = src;
                }

                bgFadeTimerId = setTimeout(() => {
                    bgVideoEl.classList.add('hidden');
                    bgVideoEl.pause();
                    bgFadeTimerId = null;
                }, 860);
            } else if (type === 'video' && isMediaActive) {
                bgImageEl.classList.remove('is-visible');
                bgVideoEl.classList.remove('is-visible');
                bgVideoEl.loop = Boolean(loop);
                bgVideoEl.muted = Boolean(mute);
                bgVideoEl.style.filter = blur > 0 ? `blur(${blur}px)` : 'none';
                bgVideoEl.classList.remove('hidden');

                const revealVid = () => {
                    requestAnimationFrame(() => bgVideoEl.classList.add('is-visible'));
                };
                bgVideoEl.onloadeddata = revealVid;
                if (bgVideoEl.getAttribute('src') !== src) {
                    bgVideoEl.src = src;
                }
                bgVideoEl.play().then(revealVid).catch(() => { revealVid(); });

                bgFadeTimerId = setTimeout(() => {
                    bgImageEl.classList.add('hidden');
                    bgFadeTimerId = null;
                }, 860);
            } else {
                bgImageEl.classList.remove('is-visible');
                bgVideoEl.classList.remove('is-visible');
                bgFadeTimerId = setTimeout(() => {
                    bgImageEl.classList.add('hidden');
                    bgVideoEl.classList.add('hidden');
                    bgVideoEl.pause();
                    bgFadeTimerId = null;
                }, 860);
            }
        }
    }

    if (bgDimOverlayEl) {
        bgDimOverlayEl.style.background = isMediaActive
            ? `rgba(0, 0, 0, ${Math.min(90, Math.max(0, Number(dim) || 0)) / 100})`
            : 'rgba(0, 0, 0, 0)';
    }
}

function applySettings(settings) {
    if (settings.motionType && settings.motionType !== currentMotionType) {
        updateBackgroundMotion(settings.motionType);
    }

    if (settings.bgGradientStart && settings.bgGradientEnd) {
        const bgDisplay = document.querySelector('.background-display');
        if (bgDisplay) {
            bgDisplay.style.background = `radial-gradient(circle at center, ${settings.bgGradientStart} 0%, ${settings.bgGradientEnd} 100%)`;
        }
    }

    if (settings.fontSize) {
        slideStyleState.fontSize = settings.fontSize;
    }

    if (settings.textAlign) {
        slideStyleState.textAlign = settings.textAlign;
    }

    if (settings.textColor) {
        slideStyleState.textColor = settings.textColor;

        const mainTitle = document.getElementById('defMainTxt');
        const sub1 = document.getElementById('defSub1Txt');
        const sub2 = document.getElementById('defSub2Txt');
        const forceCustom = Boolean(settings.useCustomTextColor);

        if (mainTitle) {
            if (forceCustom || !settings.eventTheme || settings.eventTheme === 'none' || settings.eventTheme === 'special') {
                mainTitle.style.setProperty('--custom-text-color', settings.textColor);
                mainTitle.classList.add('has-custom-color');
                mainTitle.style.background = 'none';
                mainTitle.style.webkitBackgroundClip = 'initial';
                mainTitle.style.backgroundClip = 'initial';
                mainTitle.style.color = settings.textColor;
            } else {
                mainTitle.classList.remove('has-custom-color');
                mainTitle.style.background = '';
                mainTitle.style.webkitBackgroundClip = '';
                mainTitle.style.backgroundClip = '';
                mainTitle.style.color = '';
            }
        }
        if (forceCustom) {
            if (sub1) sub1.style.color = settings.textColor;
            if (sub2) sub2.style.color = settings.textColor;
        } else {
            if (sub1) sub1.style.color = '';
            if (sub2) sub2.style.color = '';
        }
    }

    applyStyleToAllLayers();

    if (document.getElementById('defSub1Txt')) document.getElementById('defSub1Txt').textContent = settings.defSub1 || '';
    if (document.getElementById('defSub2Txt')) document.getElementById('defSub2Txt').textContent = settings.defSub2 || '';
    if (document.getElementById('defMainTxt')) document.getElementById('defMainTxt').textContent = settings.defMain || '';
    if (document.getElementById('defLocTxt')) document.getElementById('defLocTxt').textContent = settings.defLoc || '';

    if (settings.textAnimation && settings.textAnimation !== activeTextAnimation) {
        activeTextAnimation = settings.textAnimation;
        // Preview the newly selected animation smoothly right on the active slide if showing
        if (isSlideShowing && currentDisplayedContent) {
            animateLayerIn(activeLayerIdx, activeTextAnimation);
        }
    }

    if (settings.hideDefaultText !== undefined) {
        hideDefaultText = Boolean(settings.hideDefaultText);
        syncDefaultOverlayVisibility();
    }

    // Event Theme & Special Graphical Animations
    if (settings.eventTheme !== undefined) {
        const prevTheme = activeEventTheme;
        activeEventTheme = settings.eventTheme || 'none';
        if (defaultOverlayEl) {
            defaultOverlayEl.setAttribute('data-event-theme', activeEventTheme);
            if ((activeEventTheme === 'christmas' || activeEventTheme === 'newyear') && !settings.useCustomTextColor) {
                const mainTitle = document.getElementById('defMainTxt');
                if (mainTitle) {
                    mainTitle.classList.remove('has-custom-color');
                    mainTitle.style.background = '';
                    mainTitle.style.webkitBackgroundClip = '';
                    mainTitle.style.backgroundClip = '';
                    mainTitle.style.color = '';
                }
            }
            if (prevTheme !== activeEventTheme && activeEventTheme !== 'none') {
                replayDefaultScreenEntrance();
            }
        }
    }

    // Countdown Configuration
    if (settings.countdownEnabled !== undefined) {
        countdownConfig.enabled = Boolean(settings.countdownEnabled);
    }
    if (settings.countdownTargetMs) {
        const newTarget = Number(settings.countdownTargetMs);
        if (newTarget !== countdownConfig.targetMs) {
            countdownConfig.targetMs = newTarget;
            celebrationTriggered = false;
            lastFinalSecond = null;
        }
    }
    if (settings.countdownMode) countdownConfig.mode = settings.countdownMode;
    if (settings.countdownTitle !== undefined) countdownConfig.title = settings.countdownTitle;
    if (settings.countdownCompleteTitle !== undefined) countdownConfig.completeTitle = settings.countdownCompleteTitle;
    if (settings.countdownCompleteSub !== undefined) countdownConfig.completeSub = settings.countdownCompleteSub;

    renderCountdownUI();

    if (!activeLocalMedia) {
        applyBackgroundMedia({
            type: settings.bgMediaType || 'none',
            src: settings.bgMediaUrl || '',
            dim: settings.bgMediaDim ?? 45,
            blur: settings.bgMediaBlur ?? 0,
            loop: settings.bgVideoLoop ?? true,
            mute: settings.bgVideoMute ?? true
        });
    } else {
        applyBackgroundMedia({
            type: activeLocalMedia.type,
            src: activeLocalMedia.objectUrl,
            dim: settings.bgMediaDim ?? activeLocalMedia.dim ?? 45,
            blur: settings.bgMediaBlur ?? activeLocalMedia.blur ?? 0,
            loop: settings.bgVideoLoop ?? activeLocalMedia.loop ?? true,
            mute: settings.bgVideoMute ?? activeLocalMedia.mute ?? true
        });
    }
}

// ═══════════════════════════════════════════════
//  Countdown Renderer
// ═══════════════════════════════════════════════
function renderCountdownUI() {
    if (!countdownCorner || !countdownFullscreen) return;

    if (!countdownConfig.enabled) {
        countdownCorner.classList.add('hidden');
        countdownFullscreen.classList.add('hidden');
        syncDefaultOverlayVisibility();
        return;
    }

    const remainingMs = countdownConfig.targetMs - Date.now();
    const isDone = remainingMs <= 0;
    const totalSec = Math.max(0, Math.floor(remainingMs / 1000));
    const days = Math.floor(totalSec / 86400);
    const hrs = Math.floor((totalSec % 86400) / 3600);
    const mins = Math.floor((totalSec % 3600) / 60);
    const secs = totalSec % 60;
    const pad = n => String(n).padStart(2, '0');

    const compactStr = isDone
        ? '00:00'
        : (days > 0 ? `${days}d ${pad(hrs)}:${pad(mins)}:${pad(secs)}` : (hrs > 0 ? `${pad(hrs)}:${pad(mins)}:${pad(secs)}` : `${pad(mins)}:${pad(secs)}`));

    if (isDone && !celebrationTriggered) {
        celebrationTriggered = true;
        triggerEventFX('fireworks_grand');
    }

    if (countdownConfig.mode === 'fullscreen') {
        countdownCorner.classList.add('hidden');
        countdownFullscreen.classList.remove('hidden');
        if (defaultOverlayEl) defaultOverlayEl.classList.add('hidden');

        if (cdFsLabel) {
            cdFsLabel.textContent = isDone ? '' : (countdownConfig.title || 'Countdown');
            cdFsLabel.classList.toggle('hidden', isDone);
        }

        if (isDone) {
            cdFsGrid?.classList.add('hidden');
            cdFsFinal?.classList.add('hidden');
            cdFsCelebration?.classList.remove('hidden');
            if (cdCelebrateTitle) cdCelebrateTitle.textContent = countdownConfig.completeTitle || 'Happy New Year!';
            if (cdCelebrateSub) cdCelebrateSub.textContent = countdownConfig.completeSub || '';
        } else if (totalSec <= 10 && totalSec > 0) {
            cdFsGrid?.classList.add('hidden');
            cdFsCelebration?.classList.add('hidden');
            if (cdFsFinal) {
                cdFsFinal.classList.remove('hidden');
                if (lastFinalSecond !== totalSec) {
                    lastFinalSecond = totalSec;
                    cdFsFinal.textContent = String(totalSec);
                    cdFsFinal.style.animation = 'none';
                    void cdFsFinal.offsetWidth;
                    cdFsFinal.style.animation = '';
                    spawnSparkBurst(eventFxCanvas.width * 0.5, eventFxCanvas.height * 0.5, 18, '#fbbf24');
                }
            }
        } else {
            cdFsFinal?.classList.add('hidden');
            cdFsCelebration?.classList.add('hidden');
            cdFsGrid?.classList.remove('hidden');

            const showDays = days > 0;
            const showHours = showDays || hrs > 0;
            cdUnitDays?.classList.toggle('hidden', !showDays);
            cdSepDays?.classList.toggle('hidden', !showDays);
            cdUnitHours?.classList.toggle('hidden', !showHours);
            cdSepHours?.classList.toggle('hidden', !showHours);

            if (cdDays) cdDays.textContent = pad(days);
            if (cdHours) cdHours.textContent = pad(hrs);
            if (cdMins) cdMins.textContent = pad(mins);
            if (cdSecs) cdSecs.textContent = pad(secs);
        }
    } else {
        // Corner pill mode
        countdownFullscreen.classList.add('hidden');
        countdownCorner.classList.remove('hidden');
        syncDefaultOverlayVisibility();
        if (cdCornerLabel) cdCornerLabel.textContent = isDone ? (countdownConfig.completeTitle || 'Celebration!') : (countdownConfig.title || 'Countdown');
        if (cdCornerTime) cdCornerTime.textContent = isDone ? '🎉' : compactStr;
    }
}

setInterval(renderCountdownUI, 500);

// ═══════════════════════════════════════════════
//  GPU-Light Canvas Event Animations (Fireworks, Christmas Star, Sparkles)
// ═══════════════════════════════════════════════
let fxParticles = [];
let fxFrameId = null;
let grandFxTimer = null;

function resizeFxCanvas() {
    if (!eventFxCanvas) return;
    eventFxCanvas.width = window.innerWidth;
    eventFxCanvas.height = window.innerHeight;
}
window.addEventListener('resize', resizeFxCanvas);
resizeFxCanvas();

const FIREWORK_PALETTES = [
    ['#fbbf24', '#fef08a', '#f59e0b', '#ffffff'],
    ['#60a5fa', '#e0f2fe', '#a78bfa', '#fbbf24'],
    ['#34d399', '#fef08a', '#fb7185', '#ffffff']
];

function spawnFirework(x, y, count = 56) {
    if (!eventFxCanvas) return;
    const palette = FIREWORK_PALETTES[Math.floor(Math.random() * FIREWORK_PALETTES.length)];
    for (let i = 0; i < count; i++) {
        const angle = (Math.PI * 2 * i) / count + (Math.random() - 0.5) * 0.2;
        const speed = 1.6 + Math.random() * 5.2;
        fxParticles.push({
            x,
            y,
            vx: Math.cos(angle) * speed,
            vy: Math.sin(angle) * speed,
            radius: 1.8 + Math.random() * 2.8,
            color: palette[Math.floor(Math.random() * palette.length)],
            alpha: 1,
            decay: 0.01 + Math.random() * 0.012,
            gravity: 0.06,
            shape: 'dot'
        });
    }
    ensureFxLoop();
}

function spawnSparkBurst(x, y, count = 36, color = '#fde68a') {
    if (!eventFxCanvas) return;
    for (let i = 0; i < count; i++) {
        const angle = Math.random() * Math.PI * 2;
        const speed = 0.8 + Math.random() * 4.2;
        fxParticles.push({
            x,
            y,
            vx: Math.cos(angle) * speed,
            vy: Math.sin(angle) * speed - 1.2,
            radius: 2 + Math.random() * 3.5,
            color,
            alpha: 1,
            decay: 0.008 + Math.random() * 0.01,
            gravity: 0.025,
            shape: 'star'
        });
    }
    ensureFxLoop();
}

function spawnAmbientThemeParticle() {
    if (!eventFxCanvas || fxParticles.length > 220) return;
    if (activeEventTheme === 'christmas') {
        const isGold = Math.random() < 0.45;
        fxParticles.push({
            x: Math.random() * eventFxCanvas.width,
            y: -10,
            vx: (Math.random() - 0.5) * 0.7,
            vy: 0.8 + Math.random() * 1.4,
            radius: isGold ? (2.5 + Math.random() * 3.2) : (2 + Math.random() * 2.8),
            color: isGold ? '#fde68a' : '#f8fafc',
            alpha: 0.85,
            decay: 0.0018,
            gravity: 0,
            shape: isGold ? 'star' : 'dot'
        });
        ensureFxLoop();
    } else if (activeEventTheme === 'newyear') {
        if (Math.random() < 0.035) {
            spawnFirework(
                eventFxCanvas.width * (0.15 + Math.random() * 0.7),
                eventFxCanvas.height * (0.16 + Math.random() * 0.38),
                42
            );
        } else if (Math.random() < 0.4) {
            fxParticles.push({
                x: Math.random() * eventFxCanvas.width,
                y: eventFxCanvas.height + 10,
                vx: (Math.random() - 0.5) * 0.5,
                vy: -(0.7 + Math.random() * 1.2),
                radius: 2 + Math.random() * 2.8,
                color: Math.random() < 0.7 ? '#fbbf24' : '#fef9c3',
                alpha: 0.8,
                decay: 0.003,
                gravity: 0,
                shape: 'star'
            });
            ensureFxLoop();
        }
    } else if (activeEventTheme === 'special') {
        if (Math.random() < 0.32) {
            fxParticles.push({
                x: Math.random() * eventFxCanvas.width,
                y: eventFxCanvas.height + 10,
                vx: (Math.random() - 0.5) * 0.4,
                vy: -(0.6 + Math.random() * 1.1),
                radius: 2 + Math.random() * 2.6,
                color: '#fde68a',
                alpha: 0.78,
                decay: 0.0035,
                gravity: 0,
                shape: 'star'
            });
            ensureFxLoop();
        }
    }
}

setInterval(spawnAmbientThemeParticle, 220);

function triggerEventFX(fxType) {
    if (!eventFxCanvas) return;
    const w = eventFxCanvas.width;
    const h = eventFxCanvas.height;

    if (fxType === 'fireworks_grand') {
        if (grandFxTimer) clearInterval(grandFxTimer);
        spawnFirework(w * 0.28, h * 0.3, 64);
        spawnFirework(w * 0.72, h * 0.28, 64);
        setTimeout(() => spawnFirework(w * 0.5, h * 0.22, 80), 320);

        let rounds = 0;
        grandFxTimer = setInterval(() => {
            rounds++;
            spawnFirework(w * (0.15 + Math.random() * 0.7), h * (0.16 + Math.random() * 0.4), 56);
            if (rounds >= 14) {
                clearInterval(grandFxTimer);
                grandFxTimer = null;
            }
        }, 700);
    } else if (fxType === 'fireworks') {
        spawnFirework(w * 0.25, h * 0.32, 54);
        setTimeout(() => spawnFirework(w * 0.75, h * 0.28, 54), 250);
        setTimeout(() => spawnFirework(w * 0.5, h * 0.24, 68), 520);
    } else if (fxType === 'christmas_glow') {
        spawnSparkBurst(w * 0.5, h * 0.22, 48, '#fef08a');
        setTimeout(() => spawnSparkBurst(w * 0.32, h * 0.48, 28, '#34d399'), 200);
        setTimeout(() => spawnSparkBurst(w * 0.68, h * 0.48, 28, '#fb7185'), 360);
    } else {
        spawnSparkBurst(w * 0.5, h * 0.45, 52, '#fde68a');
    }

    if (!isSlideShowing && defaultOverlayEl && activeEventTheme !== 'none') {
        replayDefaultScreenEntrance();
    }
}

function drawStar(ctx, x, y, r) {
    ctx.beginPath();
    ctx.moveTo(x, y - r);
    ctx.lineTo(x + r * 0.32, y - r * 0.32);
    ctx.lineTo(x + r, y);
    ctx.lineTo(x + r * 0.32, y + r * 0.32);
    ctx.lineTo(x, y + r);
    ctx.lineTo(x - r * 0.32, y + r * 0.32);
    ctx.lineTo(x - r, y);
    ctx.lineTo(x - r * 0.32, y - r * 0.32);
    ctx.closePath();
    ctx.fill();
}

function ensureFxLoop() {
    if (fxFrameId !== null || !fxCtx) return;
    fxFrameId = requestAnimationFrame(stepFxLoop);
}

function stepFxLoop() {
    if (!fxCtx || !eventFxCanvas) {
        fxFrameId = null;
        return;
    }

    fxCtx.clearRect(0, 0, eventFxCanvas.width, eventFxCanvas.height);

    for (let i = fxParticles.length - 1; i >= 0; i--) {
        const p = fxParticles[i];
        p.x += p.vx;
        p.y += p.vy;
        p.vy += p.gravity;
        p.vx *= 0.99;
        p.alpha -= p.decay;

        if (p.alpha <= 0 || p.y > eventFxCanvas.height + 40) {
            fxParticles.splice(i, 1);
            continue;
        }

        fxCtx.globalAlpha = Math.max(0, Math.min(1, p.alpha));
        fxCtx.fillStyle = p.color;
        if (p.shape === 'star') {
            drawStar(fxCtx, p.x, p.y, p.radius * 1.45);
        } else {
            fxCtx.beginPath();
            fxCtx.arc(p.x, p.y, p.radius, 0, Math.PI * 2);
            fxCtx.fill();
        }
    }
    fxCtx.globalAlpha = 1;

    if (fxParticles.length > 0) {
        fxFrameId = requestAnimationFrame(stepFxLoop);
    } else {
        fxFrameId = null;
    }
}

// ═══════════════════════════════════════════════
//  Standard Background Motion Particles
// ═══════════════════════════════════════════════
function updateBackgroundMotion(type) {
    const particlesContainer = document.getElementById('particles');
    if (!particlesContainer) return;

    currentMotionType = type;
    particlesContainer.innerHTML = '';

    if (type === 'none') return;

    const count = type === 'snow' ? 120 : (type === 'bubbles' ? 40 : 80);

    for (let i = 0; i < count; i++) {
        const particle = document.createElement('div');
        particle.style.position = 'absolute';
        particle.style.borderRadius = '50%';

        const swayAmount = (Math.random() * 40 - 20) + 'vw';
        particle.style.setProperty('--sway', swayAmount);

        if (type === 'snow') {
            const size = Math.random() * 4 + 2;
            particle.style.width = size + 'px';
            particle.style.height = size + 'px';
            particle.style.background = '#ffffff';
            particle.style.boxShadow = `0 0 ${size * 2}px rgba(255, 255, 255, 0.8)`;
            particle.style.top = '-20px';
            particle.style.left = Math.random() * 100 + '%';
            particle.style.opacity = Math.random() * 0.6 + 0.2;
            if (size > 4) particle.style.filter = 'blur(1px)';
            particle.style.animation = `snow-fall ${Math.random() * 12 + 6}s infinite ease-in-out`;
            particle.style.animationDelay = `-${Math.random() * 10}s`;
        } else if (type === 'bubbles') {
            const size = Math.random() * 30 + 10;
            particle.style.width = size + 'px';
            particle.style.height = size + 'px';
            particle.style.background = 'linear-gradient(135deg, rgba(255,255,255,0.4) 0%, rgba(255,255,255,0.05) 100%)';
            particle.style.border = '1px solid rgba(255, 255, 255, 0.4)';
            particle.style.boxShadow = 'inset 0 0 10px rgba(255,255,255,0.2), 0 0 10px rgba(255,255,255,0.1)';
            particle.style.backdropFilter = 'blur(2px)';
            particle.style.bottom = '-40px';
            particle.style.left = Math.random() * 100 + '%';
            particle.style.opacity = Math.random() * 0.5 + 0.1;
            particle.style.animation = `bubble-rise ${Math.random() * 18 + 8}s infinite ease-in-out`;
            particle.style.animationDelay = `-${Math.random() * 15}s`;
        } else if (type === 'float-down') {
            const size = Math.random() * 5 + 1.5;
            particle.style.width = size + 'px';
            particle.style.height = size + 'px';
            particle.style.background = 'rgba(255, 255, 255, 0.9)';
            particle.style.boxShadow = `0 0 ${size * 3}px rgba(255, 255, 255, 0.9), 0 0 ${size * 6}px rgba(2, 137, 255, 0.5)`;
            particle.style.top = '-20px';
            particle.style.left = Math.random() * 100 + '%';
            particle.style.opacity = Math.random() * 0.7 + 0.3;
            particle.style.animation = `float-down ${Math.random() * 25 + 10}s infinite ease-in-out`;
            particle.style.animationDelay = `-${Math.random() * 20}s`;
        } else {
            const size = Math.random() * 5 + 1.5;
            particle.style.width = size + 'px';
            particle.style.height = size + 'px';
            particle.style.background = 'rgba(255, 255, 255, 0.9)';
            particle.style.boxShadow = `0 0 ${size * 3}px rgba(255, 255, 255, 0.9), 0 0 ${size * 6}px rgba(255, 170, 0, 0.4)`;
            particle.style.bottom = '-20px';
            particle.style.left = Math.random() * 100 + '%';
            particle.style.opacity = Math.random() * 0.7 + 0.3;
            particle.style.animation = `float-up ${Math.random() * 25 + 10}s infinite ease-in-out`;
            particle.style.animationDelay = `-${Math.random() * 20}s`;
        }

        particlesContainer.appendChild(particle);
    }
}

const styleInit = document.createElement('style');
styleInit.innerHTML = `
@keyframes float-up {
    0% { transform: translateY(0) translateX(0); opacity: 0; }
    15% { opacity: 1; }
    85% { opacity: 1; }
    100% { transform: translateY(-110vh) translateX(var(--sway)); opacity: 0; }
}
@keyframes float-down {
    0% { transform: translateY(0) translateX(0); opacity: 0; }
    15% { opacity: 1; }
    85% { opacity: 1; }
    100% { transform: translateY(110vh) translateX(var(--sway)); opacity: 0; }
}
@keyframes snow-fall {
    0% { transform: translateY(0) translateX(0); opacity: 0; }
    10% { opacity: 1; }
    90% { opacity: 1; }
    100% { transform: translateY(110vh) translateX(var(--sway)); opacity: 0; }
}
@keyframes bubble-rise {
    0% { transform: translateY(0) scale(0.6) translateX(0); opacity: 0; }
    15% { opacity: 1; }
    85% { opacity: 1; }
    100% { transform: translateY(-110vh) scale(1.4) translateX(var(--sway)); opacity: 0; }
}
`;
document.head.appendChild(styleInit);

updateBackgroundMotion('float-up');
