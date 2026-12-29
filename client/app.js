(function () {
    "use strict";

    var csInterface = new CSInterface();
    var hostAppId = (csInterface.hostEnvironment && csInterface.hostEnvironment.appId) ? csInterface.hostEnvironment.appId : "AEFT";
    var isPPro = (hostAppId === "PPRO");
    var extRootPath = "";
    var STORAGE_KEY = "kms_settings_v1";

    var DEFAULT_SETTINGS = {
        keyScale: 100,
        mouseScale: 45,
        pressFrames: 10,
        depthPct: 75,
        continuous: false,
        autoPress: false,
        layoutRow: true,
        addSfx: false,
        recent: []
    };

    var state = loadSettings();
    var isListening = false;
    var isBusy = false;

    // DOM refs
    var tabBtns = document.querySelectorAll(".tab-btn");
    var panels = {
        keybinds: document.getElementById("panel-keybinds"),
        mouse: document.getElementById("panel-mouse")
    };
    var btnSettings = document.getElementById("btn-settings");
    var settingsDrawer = document.getElementById("settings-drawer");

    var optKeyScale = document.getElementById("opt-key-scale");
    var valKeyScale = document.getElementById("val-key-scale");
    var optMouseScale = document.getElementById("opt-mouse-scale");
    var valMouseScale = document.getElementById("val-mouse-scale");
    var optPressFrames = document.getElementById("opt-press-frames");
    var valPressFrames = document.getElementById("val-press-frames");
    var optDepth = document.getElementById("opt-depth");
    var valDepth = document.getElementById("val-depth");
    var btnResetSettings = document.getElementById("btn-reset-settings");
    var btnSyncAssets = document.getElementById("btn-sync-assets");

    var btnListen = document.getElementById("btn-listen");
    var listenTitle = document.getElementById("listen-title");
    var listenSub = document.getElementById("listen-sub");
    var previewKeycap = document.getElementById("preview-keycap");
    var previewKeycapText = document.getElementById("preview-keycap-text");
    var keyTrap = document.getElementById("key-trap");

    var togContinuous = document.getElementById("tog-continuous");
    var togAutoPress = document.getElementById("tog-autopress");
    var togRow = document.getElementById("tog-row");
    var togSfx = document.getElementById("tog-sfx");

    var btnPress = document.getElementById("btn-press");
    var btnExtend = document.getElementById("btn-extend");
    var btnClearAnim = document.getElementById("btn-clear-anim");

    var customForm = document.getElementById("custom-form");
    var customInput = document.getElementById("custom-input");
    var customSize = document.getElementById("custom-size");
    var recentWrap = document.getElementById("recent-wrap");
    var recentKeysEl = document.getElementById("recent-keys");

    var btnMouseRepeat = document.getElementById("btn-mouse-repeat");
    var btnMouseExtend = document.getElementById("btn-mouse-extend");

    var statusbar = document.getElementById("statusbar");
    var statusText = document.getElementById("status-text");

    // -------------------------------------------------------------------------
    // Settings Persistence
    // -------------------------------------------------------------------------
    function loadSettings() {
        try {
            var raw = localStorage.getItem(STORAGE_KEY);
            if (raw) {
                var parsed = JSON.parse(raw);
                return Object.assign({}, DEFAULT_SETTINGS, parsed);
            }
        } catch (e) {}
        return Object.assign({}, DEFAULT_SETTINGS);
    }

    function saveSettings() {
        try {
            localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
        } catch (e) {}
    }

    function syncControlsFromState() {
        optKeyScale.value = state.keyScale;
        valKeyScale.textContent = state.keyScale + "%";
        optMouseScale.value = state.mouseScale;
        valMouseScale.textContent = state.mouseScale + "%";
        optPressFrames.value = state.pressFrames;
        valPressFrames.textContent = state.pressFrames + "f";
        optDepth.value = state.depthPct;
        valDepth.textContent = state.depthPct + "%";

        togContinuous.classList.toggle("active", !!state.continuous);
        togAutoPress.classList.toggle("active", !!state.autoPress);
        togRow.classList.toggle("active", !!state.layoutRow);
        togSfx.classList.toggle("active", !!state.addSfx);
        renderRecentKeys();
    }

    // -------------------------------------------------------------------------
    // Status Helper
    // -------------------------------------------------------------------------
    function setStatus(msg, mode) {
        statusbar.className = "statusbar " + (mode || "");
        statusText.textContent = msg;
    }
    window.KMS_setStatus = setStatus;

    // -------------------------------------------------------------------------
    // ExtendScript Bridge
    // -------------------------------------------------------------------------
    function escJS(str) {
        return String(str)
            .replace(/\\/g, "\\\\")
            .replace(/"/g, '\\"')
            .replace(/\r/g, "")
            .replace(/\n/g, "");
    }

    function evalHost(expr, cb) {
        csInterface.evalScript(expr, function (raw) {
            if (!raw || raw === "EvalScript error.") {
                if (cb) cb({ ok: false, error: "Failed to communicate with " + (isPPro ? "Premiere Pro." : "After Effects.") });
                return;
            }
            try {
                var data = JSON.parse(raw);
                if (cb) cb(data);
            } catch (e) {
                if (cb) cb({ ok: false, error: "Unexpected response: " + raw });
            }
        });
    }

    function initExtensionPath() {
        try {
            var extPath = csInterface.getSystemPath(SystemPath.EXTENSION);
            var norm = String(extPath || "");
            if (norm.indexOf("file:///") === 0) norm = norm.slice(8);
            try { norm = decodeURIComponent(norm); } catch (eDec) {}
            norm = norm.replace(/\\/g, "/").replace(/\/+$/, "");
            extRootPath = norm;
            var hostFile = isPPro ? "/host/ppro.jsx" : "/host/index.jsx";
            // Re-evaluate host script so live auto-updates take effect immediately on panel reload
            csInterface.evalScript('$.evalFile("' + escJS(norm + hostFile) + '"); KMS.setExtensionPath("' + escJS(norm) + '");');
        } catch (e) {}
    }

    // -------------------------------------------------------------------------
    // Smart Key Classification (Normal vs Wide vs Space)
    // -------------------------------------------------------------------------
    var SPECIAL_KEYS = {
        "Space": { label: "SPACEBAR", type: "space" },
        " ": { label: "SPACEBAR", type: "space" },
        "ControlLeft": { label: "CTRL", type: "wide" },
        "ControlRight": { label: "CTRL", type: "wide" },
        "Control": { label: "CTRL", type: "wide" },
        "ShiftLeft": { label: "SHIFT", type: "wide" },
        "ShiftRight": { label: "SHIFT", type: "wide" },
        "Shift": { label: "SHIFT", type: "wide" },
        "Tab": { label: "TAB", type: "wide" },
        "AltLeft": { label: "ALT", type: "wide" },
        "AltRight": { label: "ALT", type: "wide" },
        "Alt": { label: "ALT", type: "wide" },
        "AltGraph": { label: "ALT", type: "wide" },
        "Enter": { label: "ENTER", type: "wide" },
        "NumpadEnter": { label: "ENTER", type: "wide" },
        "Escape": { label: "ESC", type: "wide" },
        "CapsLock": { label: "CAPS", type: "wide" },
        "Backspace": { label: "BACK", type: "wide" },
        "Delete": { label: "DEL", type: "wide" },
        "Insert": { label: "INS", type: "wide" },
        "Home": { label: "HOME", type: "wide" },
        "End": { label: "END", type: "wide" },
        "PageUp": { label: "PGUP", type: "wide" },
        "PageDown": { label: "PGDN", type: "wide" },
        "MetaLeft": { label: "WIN", type: "wide" },
        "MetaRight": { label: "WIN", type: "wide" },
        "ArrowUp": { label: "↑", type: "normal" },
        "ArrowDown": { label: "↓", type: "normal" },
        "ArrowLeft": { label: "←", type: "normal" },
        "ArrowRight": { label: "→", type: "normal" }
    };

    function classifyKeyboardEvent(e) {
        if (SPECIAL_KEYS[e.code]) return SPECIAL_KEYS[e.code];
        if (SPECIAL_KEYS[e.key]) return SPECIAL_KEYS[e.key];

        // Function keys F1-F12
        if (/^F([1-9]|1[0-2])$/i.test(e.key)) {
            var fn = e.key.toUpperCase();
            return { label: fn, type: fn.length >= 3 ? "wide" : "normal" };
        }

        // Letter keys KeyA..KeyZ (layout-safe)
        if (e.code && e.code.indexOf("Key") === 0 && e.code.length === 4) {
            return { label: e.code.charAt(3).toUpperCase(), type: "normal" };
        }

        // Digit keys Digit0..Digit9
        if (e.code && e.code.indexOf("Digit") === 0 && e.code.length === 6) {
            return { label: e.code.charAt(5), type: "normal" };
        }

        // Numpad digits
        if (e.code && e.code.indexOf("Numpad") === 0) {
            var tail = e.code.slice(6);
            if (/^[0-9]$/.test(tail)) return { label: tail, type: "normal" };
        }

        // Printable single char
        if (e.key && e.key.length === 1 && e.key.trim().length === 1) {
            return { label: e.key.toUpperCase(), type: "normal" };
        }

        return null;
    }

    function autoClassifyText(rawText) {
        var upper = String(rawText || "").trim().toUpperCase();
        if (!upper) return null;
        if (upper === "SPACE" || upper === "SPACEBAR" || upper === "ESPACO" || upper === "ESPAÇO") {
            return { label: "SPACEBAR", type: "space" };
        }
        if (upper.length <= 2) {
            return { label: upper, type: "normal" };
        }
        return { label: upper, type: "wide" };
    }

    // -------------------------------------------------------------------------
    // CEP Key Event Interest (prevents AE from stealing Space/Tab/W/R/Q/E)
    // -------------------------------------------------------------------------
    function registerAllKeysForCEP() {
        try {
            var interest = [];
            // Windows keyCodes: Backspace(8), Tab(9), Enter(13), Shift(16), Ctrl(17), Alt(18),
            // Caps(20), Esc(27), Space(32), PgUp..Arrows(33-40), Ins(45), Del(46),
            // 0-9(48-57), A-Z(65-90), Numpad(96-111), F1-F12(112-123), Punctuation(186-222)
            var codes = [8, 9, 13, 16, 17, 18, 20, 27, 32, 33, 34, 35, 36, 37, 38, 39, 40, 45, 46];
            var i;
            for (i = 48; i <= 57; i++) codes.push(i);
            for (i = 65; i <= 90; i++) codes.push(i);
            for (i = 96; i <= 123; i++) codes.push(i);
            for (i = 186; i <= 222; i++) codes.push(i);
            for (i = 0; i < codes.length; i++) {
                interest.push({ keyCode: codes[i] });
            }
            csInterface.registerKeyEventsInterest(JSON.stringify(interest));
        } catch (e) {}
    }

    function releaseKeysForCEP() {
        try {
            csInterface.registerKeyEventsInterest("[]");
        } catch (e) {}
    }

    // -------------------------------------------------------------------------
    // Listen Mode
    // -------------------------------------------------------------------------
    function setListening(active) {
        isListening = !!active;
        btnListen.classList.toggle("listening", isListening);
        if (isListening) {
            registerAllKeysForCEP();
            listenTitle.textContent = "Listening...";
            listenSub.textContent = state.continuous
                ? "Press multiple keys • Click here to stop"
                : "Press any key now • Click to cancel";
            setStatus("Waiting for key press...", "busy");
            try {
                window.focus();
                keyTrap.focus();
            } catch (e) {}
        } else {
            releaseKeysForCEP();
            listenTitle.textContent = "Listen Keyboard";
            listenSub.textContent = "Click and press any key";
        }
    }

    function animatePreviewKeycap(label, type) {
        previewKeycap.className = "keycap-visual " + type + " pressed";
        previewKeycapText.textContent = label;
        setTimeout(function () {
            previewKeycap.classList.remove("pressed");
        }, 260);
    }

    function pushRecentKey(label, type) {
        var list = (state.recent || []).filter(function (item) {
            return !(item.label === label && item.type === type);
        });
        list.unshift({ label: label, type: type });
        state.recent = list.slice(0, 6);
        saveSettings();
        renderRecentKeys();
    }

    function renderRecentKeys() {
        var list = state.recent || [];
        if (list.length === 0) {
            recentWrap.classList.add("hidden");
            return;
        }
        recentWrap.classList.remove("hidden");
        recentKeysEl.innerHTML = "";
        list.forEach(function (item) {
            var b = document.createElement("button");
            b.type = "button";
            b.className = "recent-chip";
            b.textContent = item.label;
            b.title = "Insert " + item.label + " (" + item.type + ")";
            b.addEventListener("click", function () {
                doInsertKey(item.label, item.type);
            });
            recentKeysEl.appendChild(b);
        });
    }

    // -------------------------------------------------------------------------
    // Core Actions
    // -------------------------------------------------------------------------
    function doInsertKey(label, keyType) {
        if (isBusy) return;
        isBusy = true;
        animatePreviewKeycap(label, keyType);
        setStatus("Inserting " + label + "...", "busy");

        var layoutMode = state.layoutRow ? "row" : "center";

        if (isPPro) {
            // Premiere Pro path: bake Light & Dark keycap PNGs straight into <ProjectRoot>/assets/
            evalHost("KMS.getTargetAssetsDir()", function (dirRes) {
                if (!dirRes || !dirRes.ok || !dirRes.dir) {
                    isBusy = false;
                    setStatus((dirRes && dirRes.error) || "Could not locate Premiere project assets folder.", "error");
                    return;
                }
                window.KMSKeycapRenderer.ensureKeycapPair(extRootPath, dirRes.dir, label, keyType, function (err, pair) {
                    if (err || !pair) {
                        isBusy = false;
                        setStatus("Failed to render keycap PNG: " + (err ? err.message : "unknown"), "error");
                        return;
                    }
                    var pScript = 'KMS.insertKeybindFromFiles("' +
                        escJS(label) + '","' +
                        escJS(keyType) + '","' +
                        escJS(pair.lightPath.replace(/\\/g, "/")) + '","' +
                        escJS(pair.darkPath.replace(/\\/g, "/")) + '",' +
                        Number(pair.width) + ',' +
                        Number(state.keyScale) + ',' +
                        (state.autoPress ? "true" : "false") + ',"' +
                        layoutMode + '",' +
                        Number(state.pressFrames) + ',' +
                        Number(state.depthPct) + ',' +
                        (state.addSfx ? "true" : "false") + ')';

                    evalHost(pScript, function (res) {
                        isBusy = false;
                        if (res.ok) {
                            pushRecentKey(label, keyType);
                            var typeTag = keyType === "space" ? "Space" : (keyType === "wide" ? "Wide" : "Normal");
                            setStatus("✓ " + res.layerName + " (" + typeTag + ")", "ok");
                        } else {
                            setStatus(res.error || "Failed to insert key.", "error");
                        }
                    });
                });
            });
            return;
        }

        var script = 'KMS.insertKeybind("' +
            escJS(label) + '","' +
            escJS(keyType) + '",' +
            Number(state.keyScale) + ',' +
            (state.autoPress ? "true" : "false") + ',"' +
            layoutMode + '",' +
            Number(state.pressFrames) + ',' +
            Number(state.depthPct) + ',' +
            (state.addSfx ? "true" : "false") + ')';

        evalHost(script, function (res) {
            isBusy = false;
            if (res.ok) {
                pushRecentKey(label, keyType);
                var typeTag = keyType === "space" ? "Space" : (keyType === "wide" ? "Wide" : "Normal");
                setStatus("✓ " + res.layerName + " (" + typeTag + ")", "ok");
            } else {
                setStatus(res.error || "Failed to insert key.", "error");
            }
        });
    }

    function doTriggerPress() {
        if (isBusy) return;
        isBusy = true;
        setStatus("Applying Dark + Zoom Out...", "busy");
        var script = "KMS.triggerPressSelected(" +
            Number(state.pressFrames) + "," +
            Number(state.depthPct) + "," +
            (state.addSfx ? "true" : "false") + ")";
        evalHost(script, function (res) {
            isBusy = false;
            if (res.ok) {
                previewKeycap.classList.add("pressed");
                setTimeout(function () { previewKeycap.classList.remove("pressed"); }, 220);
                setStatus("✓ Press applied (" + res.count + " layer" + (res.count > 1 ? "s" : "") + ")", "ok");
            } else {
                setStatus(res.error || "Failed to apply press.", "error");
            }
        });
    }

    function doExtendHold() {
        if (isBusy) return;
        isBusy = true;
        setStatus("Extending hold duration...", "busy");
        var script = "KMS.extendHoldSelected(" + Number(state.pressFrames) + ")";
        evalHost(script, function (res) {
            isBusy = false;
            if (res.ok) {
                var sec = (res.holdUntil || 0).toFixed(2) + "s";
                setStatus("✓ Hold extended to " + sec, "ok");
            } else {
                setStatus(res.error || "Failed to extend hold.", "error");
            }
        });
    }

    function doClearAnim() {
        if (isBusy) return;
        isBusy = true;
        evalHost("KMS.clearPressAnimation()", function (res) {
            isBusy = false;
            if (res.ok) {
                setStatus("✓ Animation cleared", "ok");
            } else {
                setStatus(res.error || "Failed to clear animation.", "error");
            }
        });
    }

    function doImportMouse(preset) {
        if (isBusy) return;
        isBusy = true;
        setStatus("Importing Mouse (" + preset + ")...", "busy");
        var script = 'KMS.importMousePreset("' +
            escJS(preset) + '",' +
            Number(state.mouseScale) + ',' +
            (state.addSfx ? "true" : "false") + ')';
        evalHost(script, function (res) {
            isBusy = false;
            if (res.ok) {
                setStatus("✓ " + res.layerName + " inserted", "ok");
            } else {
                setStatus(res.error || "Failed to import mouse.", "error");
            }
        });
    }

    // -------------------------------------------------------------------------
    // Event Listeners
    // -------------------------------------------------------------------------

    // Tabs
    tabBtns.forEach(function (btn) {
        btn.addEventListener("click", function () {
            if (isListening) setListening(false);
            var target = btn.getAttribute("data-tab");
            tabBtns.forEach(function (b) {
                var active = b === btn;
                b.classList.toggle("active", active);
                b.setAttribute("aria-selected", active ? "true" : "false");
            });
            Object.keys(panels).forEach(function (k) {
                panels[k].classList.toggle("active", k === target);
            });
        });
    });

    // Settings Drawer
    btnSettings.addEventListener("click", function () {
        var open = settingsDrawer.classList.toggle("hidden");
        btnSettings.classList.toggle("active", !open);
    });

    optKeyScale.addEventListener("input", function () {
        state.keyScale = Number(optKeyScale.value);
        valKeyScale.textContent = state.keyScale + "%";
        saveSettings();
    });
    optMouseScale.addEventListener("input", function () {
        state.mouseScale = Number(optMouseScale.value);
        valMouseScale.textContent = state.mouseScale + "%";
        saveSettings();
    });
    optPressFrames.addEventListener("input", function () {
        state.pressFrames = Number(optPressFrames.value);
        valPressFrames.textContent = state.pressFrames + "f";
        saveSettings();
    });
    optDepth.addEventListener("input", function () {
        state.depthPct = Number(optDepth.value);
        valDepth.textContent = state.depthPct + "%";
        saveSettings();
    });
    btnResetSettings.addEventListener("click", function () {
        state.keyScale = DEFAULT_SETTINGS.keyScale;
        state.mouseScale = DEFAULT_SETTINGS.mouseScale;
        state.pressFrames = DEFAULT_SETTINGS.pressFrames;
        state.depthPct = DEFAULT_SETTINGS.depthPct;
        saveSettings();
        syncControlsFromState();
        setStatus("Defaults restored", "ok");
    });

    if (btnSyncAssets) {
        btnSyncAssets.addEventListener("click", function () {
            if (isBusy) return;
            isBusy = true;
            setStatus("Syncing assets to project folder...", "busy");
            evalHost("KMS.syncAssetsToProject()", function (res) {
                isBusy = false;
                if (res.ok) {
                    setStatus("✓ Synced to ./assets (" + res.syncedFiles + " files, " + res.healedComps + " fixed)", "ok");
                } else {
                    setStatus(res.error || "Failed to sync assets.", "error");
                }
            });
        });
    }

    // Listen button
    btnListen.addEventListener("click", function () {
        setListening(!isListening);
    });

    // Global key capture while listening
    window.addEventListener("keydown", function (e) {
        if (!isListening) return;
        e.preventDefault();
        e.stopPropagation();
        if (e.repeat) return;

        var info = classifyKeyboardEvent(e);
        if (!info) return;

        if (!state.continuous) {
            setListening(false);
        }
        doInsertKey(info.label, info.type);
    }, true);

    // Toggle pills
    togContinuous.addEventListener("click", function () {
        state.continuous = !state.continuous;
        saveSettings();
        syncControlsFromState();
        if (isListening) setListening(true);
    });
    togAutoPress.addEventListener("click", function () {
        state.autoPress = !state.autoPress;
        saveSettings();
        syncControlsFromState();
    });
    togRow.addEventListener("click", function () {
        state.layoutRow = !state.layoutRow;
        saveSettings();
        syncControlsFromState();
    });
    togSfx.addEventListener("click", function () {
        state.addSfx = !state.addSfx;
        saveSettings();
        syncControlsFromState();
    });

    // Animation actions
    btnPress.addEventListener("click", doTriggerPress);
    btnExtend.addEventListener("click", doExtendHold);
    btnClearAnim.addEventListener("click", doClearAnim);

    // Quick keys
    document.querySelectorAll(".qkey").forEach(function (btn) {
        btn.addEventListener("click", function () {
            if (isListening) setListening(false);
            doInsertKey(btn.getAttribute("data-label"), btn.getAttribute("data-type"));
        });
    });

    // Custom key form
    customForm.addEventListener("submit", function (e) {
        e.preventDefault();
        if (isListening) setListening(false);
        var raw = customInput.value.trim();
        if (!raw) return;
        var mode = customSize.value;
        var info = autoClassifyText(raw);
        if (!info) return;
        var finalType = (mode === "auto") ? info.type : mode;
        var finalLabel = (mode === "auto") ? info.label : raw.toUpperCase();
        customInput.value = "";
        doInsertKey(finalLabel, finalType);
    });

    // Mouse buttons
    document.querySelectorAll("[data-mouse]").forEach(function (btn) {
        btn.addEventListener("click", function () {
            doImportMouse(btn.getAttribute("data-mouse"));
        });
    });

    btnMouseRepeat.addEventListener("click", doTriggerPress);
    btnMouseExtend.addEventListener("click", doExtendHold);

    // Init
    syncControlsFromState();
    initExtensionPath();
})();
