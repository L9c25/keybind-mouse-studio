// Keybind & Mouse Studio - Premiere Pro Offscreen Canvas Keycap PNG Baker
// Renders pixel-identical Light & Dark keycap PNGs with bundled VALVE Pulp Bold font
// straight into <ProjectRoot>/assets/ in <10ms.

(function () {
    "use strict";

    var hasNode = typeof window.require === "function";
    var fontLoaded = false;

    var SPECS = {
        normal: { w: 260, h: 240, light: "tpl_normal_light.png", dark: "tpl_normal_dark.png" },
        wide:   { w: 340, h: 240, light: "tpl_wide_light.png",   dark: "tpl_wide_dark.png"   },
        space:  { w: 940, h: 240, light: "tpl_space_light.png",  dark: "tpl_space_dark.png"  }
    };

    function safeKeyFileName(label) {
        var clean = String(label || "KEY")
            .replace(/\//g, "SLASH")
            .replace(/\\/g, "BSLASH")
            .replace(/:/g, "COLON")
            .replace(/\*/g, "STAR")
            .replace(/\?/g, "QMARK")
            .replace(/\"/g, "QUOTE")
            .replace(/</g, "LT")
            .replace(/>/g, "GT")
            .replace(/\|/g, "PIPE")
            .replace(/\s+/g, "_");
        return clean || "KEY";
    }

    function computeCanvasFontSize(keyType, displayText) {
        var len = String(displayText).length;
        if (keyType === "normal") {
            if (len <= 1) return 95;
            if (len === 2) return 71;
            if (len === 3) return 53;
            return 41;
        }
        if (keyType === "wide") {
            if (len <= 5) return 50;
            if (len <= 7) return 41;
            if (len <= 9) return 34;
            return 28;
        }
        if (len <= 10) return 50;
        return 41;
    }

    function ensureFontLoaded(cb) {
        if (fontLoaded || !document.fonts || !document.fonts.load) {
            fontLoaded = true;
            cb();
            return;
        }
        document.fonts.load('700 64px "VALVE Pulp Bold"').then(function () {
            fontLoaded = true;
            cb();
        }, function () {
            fontLoaded = true;
            cb();
        });
    }

    function loadImage(srcPath, cb) {
        var img = new Image();
        img.onload = function () { cb(null, img); };
        img.onerror = function () { cb(new Error("Could not load template image: " + srcPath)); };
        img.src = "file:///" + srcPath.replace(/\\/g, "/").replace(/^\/+/, "");
    }

    function renderOne(tplPath, outPath, w, h, displayText, fontSize, fillColor, cb) {
        var fs = window.require("fs");
        loadImage(tplPath, function (err, img) {
            if (err) { cb(err); return; }
            var canvas = document.createElement("canvas");
            canvas.width = w;
            canvas.height = h;
            var ctx = canvas.getContext("2d");
            ctx.clearRect(0, 0, w, h);
            ctx.drawImage(img, 0, 0, w, h);

            ctx.font = '700 ' + fontSize + 'px "VALVE Pulp Bold", "Segoe UI", Arial, sans-serif';
            ctx.fillStyle = fillColor;
            ctx.textAlign = "center";
            ctx.textBaseline = "middle";
            // Center inside top keycap face (accounts for taller bottom 3D bevel)
            ctx.fillText(displayText, w / 2, 114);

            var dataUrl = canvas.toDataURL("image/png");
            var base64 = dataUrl.replace(/^data:image\/png;base64,/, "");
            try {
                fs.writeFileSync(outPath, Buffer.from(base64, "base64"));
                cb(null, outPath);
            } catch (writeErr) {
                cb(writeErr);
            }
        });
    }

    /**
     * Ensures Keybind_<SAFE>.png and Keybind_<SAFE>_Dark.png exist inside targetDir.
     */
    function ensureKeycapPair(extDir, targetDir, displayText, keyType, cb) {
        if (!hasNode) {
            cb(new Error("Node.js is required in CEP for Premiere Pro keycap generation."));
            return;
        }
        var fs = window.require("fs");
        var path = window.require("path");

        try {
            if (!fs.existsSync(targetDir)) fs.mkdirSync(targetDir, { recursive: true });
        } catch (eMk) {
            cb(eMk);
            return;
        }

        var spec = SPECS[keyType] || SPECS.normal;
        var safe = safeKeyFileName(displayText);
        var lightOut = path.join(targetDir, "Keybind_" + safe + ".png");
        var darkOut = path.join(targetDir, "Keybind_" + safe + "_Dark.png");

        // Reuse already-baked PNGs in <ProjectRoot>/assets/ if present
        if (fs.existsSync(lightOut) && fs.existsSync(darkOut)) {
            cb(null, { lightPath: lightOut, darkPath: darkOut, width: spec.w, height: spec.h });
            return;
        }

        var pproDir = path.join(extDir, "assets", "ppro");
        var tplLight = path.join(pproDir, spec.light);
        var tplDark = path.join(pproDir, spec.dark);
        var fontSize = computeCanvasFontSize(keyType, displayText);

        ensureFontLoaded(function () {
            renderOne(tplLight, lightOut, spec.w, spec.h, displayText, fontSize, "#384238", function (err1) {
                if (err1) { cb(err1); return; }
                renderOne(tplDark, darkOut, spec.w, spec.h, displayText, fontSize, "#F4EDE0", function (err2) {
                    if (err2) { cb(err2); return; }
                    cb(null, { lightPath: lightOut, darkPath: darkOut, width: spec.w, height: spec.h });
                });
            });
        });
    }

    // Warm up font on startup
    if (document.fonts && document.fonts.load) {
        try { document.fonts.load('700 64px "VALVE Pulp Bold"'); } catch (e) {}
    }

    window.KMSKeycapRenderer = {
        ensureKeycapPair: ensureKeycapPair,
        safeKeyFileName: safeKeyFileName
    };
})();
