(() => {
    const cap = window.Capacitor;

    if (!cap?.isNativePlatform() ||
        cap.getPlatform() !== 'android') return;

    const db = window.hcClient;
    const push = cap.Plugins.PushNotifications;

    if (!db || !push) return;

    let busy = false;
    let initialized = false;
    let last = 0;
    let paused = false;
    let requestedUser = null;
    let tail = Promise.resolve();
    function serial(task) {
        const next = tail.then(task);
        tail = next.catch(() => {});
        return next;
    }

    async function initialize() {
        if (initialized) return;

        await push.addListener('registration', ({ value }) => serial(async () => {
            try {
                if (paused || !requestedUser) return;
                const { data } = await db.auth.getSession();

                if (paused || data.session?.user?.id !== requestedUser) return;
                localStorage.setItem('hc50-token', value);

                const result = await db.rpc('hc54_register', {
                    p_token: value,
                    p_platform: 'android'
                });

                if (result.error) throw result.error;

                localStorage.setItem('hc50-token', value);
                last = Date.now();

                console.log('Android push registered successfully');

            } catch (error) {
                console.warn('Native registration failed:', error);
            }
        }));

        await push.addListener('registrationError', error => {
            console.warn('Firebase registration error:', error);
        });

        initialized = true;

        try {
            await push.createChannel({
                id: 'hc_premium_v2',
                name: 'Hostel Cloud Premium Alerts',
                description: 'Important hostel notifications',
                importance: 4,
                visibility: 0,
                sound: 'hc_premium.wav',
                vibration: true
            });

            console.log('Premium channel created');

        } catch (error) {
            console.warn('Premium channel creation failed:', error);
        }
    }

    window.hc50Enable = () => serial(async () => {
        if (paused) return false;
        await initialize();

        let permission = await push.checkPermissions();

        if (permission.receive === 'prompt' ||
            permission.receive === 'prompt-with-rationale') {
            permission = await push.requestPermissions();
        }

        if (permission.receive !== 'granted') {
            throw Error('Notification permission not granted');
        }

        const { data, error } = await db.auth.getSession();
        if (error) throw error;
        if (paused || !data.session || !document.querySelector('#dashboard.active')) return false;
        requestedUser = data.session.user.id;
        await push.register();
        return true;
    });

    window.hc50Disable = async () => {
        paused = true;
        requestedUser = null;
        try {
        await serial(async () => {
        const token = localStorage.getItem('hc50-token');

        if (token) {
            const result = await db.rpc('hc50_unregister', {
                p_token: token
            });

            if (result.error) throw result.error;
        }

        await push.unregister();
        localStorage.removeItem('hc50-token');
        last = 0;
        });
        } catch (error) {
            paused = false;
            throw error;
        }
    };

    window.hc51AutoPush = async (gesture = false) => {
        if (paused || busy || !document.querySelector('#dashboard.active')) return;
        if (Date.now() - last < 60000) return;

        busy = true;

        try {
            const permission = await push.checkPermissions();

            if (permission.receive === 'denied') return;

            if (permission.receive !== 'granted' && !gesture) return;

            await window.hc50Enable();

        } catch (error) {
            console.warn('Android push:', error);

        } finally {
            busy = false;
        }
    };

    document.addEventListener('visibilitychange', () => {
        if (!document.hidden) window.hc51AutoPush();
    });

    setInterval(() => window.hc51AutoPush(), 60000);

    window.hc51AutoPush();
})();
