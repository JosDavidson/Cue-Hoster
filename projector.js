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

const slideTextEl = document.getElementById('slideText');
const defaultOverlayEl = document.getElementById('defaultOverlay');

let clearTimeoutId = null;

// Listen to Firebase database changes
db.ref('projectorCommand').on('value', (snapshot) => {
    const data = snapshot.val();
    if (!data) return; // No data yet

    if (data.action === 'show_slide') {
        showSlide(data.content);
    } else if (data.action === 'clear_slide') {
        clearSlide();
    } else if (data.action === 'change_font_size') {
        slideTextEl.style.fontSize = data.size;
    } else if (data.action === 'update_settings') {
        applySettings(data);
    }
});

// Listen to persistent settings changes
db.ref('projectorSettings').on('value', (snapshot) => {
    const settings = snapshot.val();
    if (settings) {
        applySettings(settings);
    }
});

function showSlide(content) {
    // Hide default text when presenting
    if (defaultOverlayEl) {
        defaultOverlayEl.classList.add('hidden');
    }

    // Fade out first
    slideTextEl.classList.remove('show');
    
    if (clearTimeoutId) {
        clearTimeout(clearTimeoutId);
    }

    // Wait for transition to complete, then update and fade in
    setTimeout(() => {
        slideTextEl.textContent = content;
        slideTextEl.classList.add('show');
    }, 300); // Must match CSS transition time
}

function clearSlide() {
    slideTextEl.classList.remove('show');
    
    clearTimeoutId = setTimeout(() => {
        slideTextEl.textContent = '';
        // Re-show default text
        if (defaultOverlayEl) {
            defaultOverlayEl.classList.remove('hidden');
        }
    }, 500);
}

// Ensure the page takes full size
window.addEventListener('resize', () => {
    // We could adjust font sizes here based on aspect ratio if needed
});

function applySettings(settings) {
    if (settings.motionType) {
        updateBackgroundMotion(settings.motionType);
    }
    
    if (settings.bgGradientStart && settings.bgGradientEnd) {
        const bgDisplay = document.querySelector('.background-display');
        if (bgDisplay) {
            bgDisplay.style.background = `radial-gradient(circle at center, ${settings.bgGradientStart} 0%, ${settings.bgGradientEnd} 100%)`;
        }
    }

    if (settings.textColor) {
        slideTextEl.style.background = 'none';
        slideTextEl.style.webkitBackgroundClip = 'initial';
        slideTextEl.style.color = settings.textColor;
        
        const mainTitle = document.getElementById('defMainTxt');
        if (mainTitle) {
            mainTitle.style.background = 'none';
            mainTitle.style.webkitBackgroundClip = 'initial';
            mainTitle.style.color = settings.textColor;
        }
    }

    if (document.getElementById('defSub1Txt')) document.getElementById('defSub1Txt').textContent = settings.defSub1 || '';
    if (document.getElementById('defSub2Txt')) document.getElementById('defSub2Txt').textContent = settings.defSub2 || '';
    if (document.getElementById('defMainTxt')) document.getElementById('defMainTxt').textContent = settings.defMain || '';
    if (document.getElementById('defLocTxt')) document.getElementById('defLocTxt').textContent = settings.defLoc || '';

    if (settings.textAnimation) {
        // Preserve current display state
        const isShowing = slideTextEl.classList.contains('show');
        slideTextEl.className = 'slide-text ' + settings.textAnimation;
        if (isShowing) {
            slideTextEl.classList.add('show');
        }
    }
}

function updateBackgroundMotion(type) {
    const particlesContainer = document.getElementById('particles');
    if (!particlesContainer) return;
    
    particlesContainer.innerHTML = '';
    
    if (type === 'none') {
        return;
    }
    
    const count = type === 'snow' ? 120 : (type === 'bubbles' ? 40 : 80);
    
    for (let i = 0; i < count; i++) {
        const particle = document.createElement('div');
        particle.style.position = 'absolute';
        particle.style.borderRadius = '50%';
        
        // Random sway value for organic CSS movement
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
            particle.style.animationDelay = `-${Math.random() * 10}s`; // start immediately
            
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
            // float-up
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

// Add keyframes dynamically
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

// Set a default
updateBackgroundMotion('float-up');
