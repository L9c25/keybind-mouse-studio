// Keybind & Mouse Studio - After Effects ExtendScript Host Engine (ES3 Safe)
// 100% Portable: Self-discovers extension install folder and builds all Keybind & Mouse
// layers directly from local PNG & WAV assets (zero .aep template path dependencies).

var KMS = (function () {
    var EXTENSION_PATH = "";

    var ROOT_FOLDER_NAME = "_KeybindStudio";
    var ASSETS_FOLDER_NAME = "Assets";
    var KEYS_FOLDER_NAME = "Keys";
    var SFX_FOLDER_NAME = "SFX";

    var SFX_FILES = ["Key_Click_1.wav", "Key_Click_2.wav"];
    var sfxToggleIndex = 0;

    var KEY_SPECS = {
        normal: {
            pngLight: "kb_normal_light.png",
            pngDark: "kb_normal_dark.png",
            lightAnchor: [1248.51, 424.00],
            darkAnchor: [1248.75, 645.50],
            darkLocalPos: [1248.61, 424.50],
            lightTextPos: [1248.90, 445.08],
            darkTextPos: [1248.90, 666.08],
            baseFontSize: 24.05,
            approxWidth: 240
        },
        wide: {
            pngLight: "kb_wide_light.png",
            pngDark: "kb_wide_dark.png",
            lightAnchor: [2031.25, 422.00],
            darkAnchor: [2031.00, 643.00],
            darkLocalPos: [2031.00, 422.00],
            lightTextPos: [2031.12, 429.68],
            darkTextPos: [2031.12, 650.68],
            baseFontSize: 12.66,
            approxWidth: 360
        },
        space: {
            pngLight: "kb_space_light.png",
            pngDark: "kb_space_dark.png",
            lightAnchor: [989.25, 424.50],
            darkAnchor: [989.00, 645.50],
            darkLocalPos: [989.00, 424.50],
            lightTextPos: [989.00, 430.08],
            darkTextPos: [989.00, 650.68],
            baseFontSize: 12.66,
            approxWidth: 860
        }
    };

    var MOUSE_PNGS = {
        base: "m_base.png",
        left_pressed: "m_left_pressed.png",
        left_fx: "m_left_fx.png",
        right_pressed: "m_right_pressed.png",
        right_fx: "m_right_fx.png",
        wheel_mouse: "m_wheel_mouse.png",
        wheel_fx: "m_wheel_fx.png",
        scroll_mouse: "m_scroll_mouse.png",
        scroll_arrows: "m_scroll_arrows.png"
    };

    // -------------------------------------------------------------------------
    // Minimal ES3 JSON serializer
    // -------------------------------------------------------------------------
    function escStr(s) {
        return String(s)
            .replace(/\\/g, "\\\\")
            .replace(/"/g, '\\"')
            .replace(/\r/g, "\\r")
            .replace(/\n/g, "\\n")
            .replace(/\t/g, "\\t");
    }

    function toJSON(val) {
        if (val === null || typeof val === "undefined") return "null";
        var t = typeof val;
        if (t === "boolean" || t === "number") return String(val);
        if (t === "string") return '"' + escStr(val) + '"';
        if (val instanceof Array) {
            var a = [];
            for (var i = 0; i < val.length; i++) a.push(toJSON(val[i]));
            return "[" + a.join(",") + "]";
        }
        var parts = [];
        for (var k in val) {
            if (val.hasOwnProperty(k)) {
                parts.push('"' + escStr(k) + '":' + toJSON(val[k]));
            }
        }
        return "{" + parts.join(",") + "}";
    }

    function ok(data) {
        var res = data || {};
        res.ok = true;
        return toJSON(res);
    }

    function fail(msg) {
        return toJSON({ ok: false, error: String(msg) });
    }

    // -------------------------------------------------------------------------
    // Self-Discovery of Plugin Install Directory (Works on ANY PC)
    // -------------------------------------------------------------------------
    function cleanPath(p) {
        if (!p) return "";
        var s = String(p);
        if (s.indexOf("file:///") === 0) s = s.slice(8);
        try { s = decodeURIComponent(s); } catch (e) {}
        s = s.replace(/\\/g, "/").replace(/\/+$/, "");
        return s;
    }

    function setExtensionPath(p) {
        EXTENSION_PATH = cleanPath(p);
        return ok({ path: EXTENSION_PATH, assetsDir: getAssetsDir() });
    }

    function hasValidAssetsDir(dir) {
        if (!dir) return false;
        var probe = new File(dir + "/png/kb_normal_light.png");
        return probe.exists;
    }

    function getAssetsDir() {
        var candidates = [];

        // 1. Explicit path from CEP CSInterface
        if (EXTENSION_PATH) {
            candidates.push(EXTENSION_PATH + "/assets");
        }

        // 2. Relative to this running host/index.jsx file itself
        try {
            if ($.fileName) {
                var f = new File($.fileName);
                if (f && f.parent && f.parent.parent) {
                    candidates.push(cleanPath(f.parent.parent.fsName) + "/assets");
                }
            }
        } catch (e1) {}

        // 3. Standard Adobe CEP user extensions path (%APPDATA%\Adobe\CEP\extensions\com.keybindmouse.studio)
        try {
            if (Folder.userData) {
                candidates.push(cleanPath(Folder.userData.fsName) + "/Adobe/CEP/extensions/com.keybindmouse.studio/assets");
            }
        } catch (e2) {}

        // 4. System-wide Adobe CEP common files path
        try {
            if (Folder.commonFiles) {
                candidates.push(cleanPath(Folder.commonFiles.fsName) + "/Adobe/CEP/extensions/com.keybindmouse.studio/assets");
            }
        } catch (e3) {}

        for (var i = 0; i < candidates.length; i++) {
            if (hasValidAssetsDir(candidates[i])) {
                return candidates[i];
            }
        }

        // Return best guess so error message shows exact expected path
        return candidates.length > 0 ? candidates[0] : "";
    }

    // -------------------------------------------------------------------------
    // Project / Folder / Footage Helpers
    // -------------------------------------------------------------------------
    function getActiveComp() {
        var item = app.project.activeItem;
        if (item && (item instanceof CompItem)) return item;
        if (app.project.selection && app.project.selection.length > 0) {
            for (var i = 0; i < app.project.selection.length; i++) {
                if (app.project.selection[i] instanceof CompItem) {
                    return app.project.selection[i];
                }
            }
        }
        return null;
    }

    function findFolderIn(parentFolder, name) {
        var targetParent = parentFolder || app.project.rootFolder;
        for (var i = 1; i <= app.project.numItems; i++) {
            var it = app.project.item(i);
            if ((it instanceof FolderItem) && it.name === name && it.parentFolder === targetParent) {
                return it;
            }
        }
        return null;
    }

    function getOrCreateFolder(parentFolder, name) {
        var f = findFolderIn(parentFolder, name);
        if (f) return f;
        f = app.project.items.addFolder(name);
        if (parentFolder) f.parentFolder = parentFolder;
        return f;
    }

    function getStudioFolder(subName) {
        var root = getOrCreateFolder(app.project.rootFolder, ROOT_FOLDER_NAME);
        if (!subName) return root;
        return getOrCreateFolder(root, subName);
    }

    function findCompByName(name, insideFolder) {
        for (var i = 1; i <= app.project.numItems; i++) {
            var it = app.project.item(i);
            if ((it instanceof CompItem) && it.name === name) {
                if (!insideFolder || it.parentFolder === insideFolder) {
                    return it;
                }
            }
        }
        return null;
    }

    function findCompAnywhere(name) {
        return findCompByName(name, null);
    }

    function findFootageByName(name) {
        for (var i = 1; i <= app.project.numItems; i++) {
            var it = app.project.item(i);
            if ((it instanceof FootageItem) && it.name === name) return it;
        }
        return null;
    }

    function ensureCompDuration(compItem, minDur) {
        if (!compItem || !(compItem instanceof CompItem)) return;
        if (compItem.duration < minDur) {
            compItem.duration = minDur;
            for (var l = 1; l <= compItem.numLayers; l++) {
                var lay = compItem.layer(l);
                try {
                    if (lay.outPoint < minDur) lay.outPoint = minDur;
                } catch (e) {}
            }
        }
    }

    function compHasMissingOrBrokenKeycap(comp) {
        if (!comp || !(comp instanceof CompItem)) return true;
        var foundVisual = false;
        for (var l = 1; l <= comp.numLayers; l++) {
            var lay = comp.layer(l);
            if (lay instanceof TextLayer) continue;
            var src = lay.source;
            if (!src) continue;
            if (src instanceof FootageItem) {
                if (src.footageMissing) return true;
                foundVisual = true;
            } else if (src instanceof CompItem) {
                // Old PSD-based precomp: check recursively for missing footage
                for (var j = 1; j <= src.numLayers; j++) {
                    var s2 = src.layer(j).source;
                    if (s2 && (s2 instanceof FootageItem) && s2.footageMissing) return true;
                }
                foundVisual = true;
            }
        }
        return !foundVisual;
    }

    // -------------------------------------------------------------------------
    // Project-Local Assets Duplication (<ProjectRoot>/assets/)
    // Ensures any teammate opening the .aep (e.g. via Dropbox) has 0 Missing Footage
    // -------------------------------------------------------------------------
    function getProjectAssetsFolder() {
        try {
            if (app.project && app.project.file && app.project.file.parent) {
                var projAssets = new Folder(app.project.file.parent.fsName + "/assets");
                if (!projAssets.exists) {
                    projAssets.create();
                }
                if (projAssets.exists) return projAssets;
            }
        } catch (e) {}
        return null;
    }

    function mirrorFileToProjectAssets(srcFile) {
        if (!srcFile || !srcFile.exists) return srcFile;
        var projAssets = getProjectAssetsFolder();
        if (!projAssets) return srcFile; // Unsaved project fallback: use extension folder until saved
        var destFile = new File(projAssets.fsName + "/" + srcFile.name);
        if (!destFile.exists || destFile.length !== srcFile.length) {
            try {
                srcFile.copy(destFile);
            } catch (e) {}
        }
        return destFile.exists ? destFile : srcFile;
    }

    function sameFilePath(f1, f2) {
        if (!f1 || !f2) return false;
        return cleanPath(f1.fsName).toLowerCase() === cleanPath(f2.fsName).toLowerCase();
    }

    // Copies PNG into <ProjectRoot>/assets/ (if project is saved) and imports/relinks from there
    function ensurePngAsset(pngFileName) {
        var assetsDir = getAssetsDir();
        var srcPngFile = new File(assetsDir + "/png/" + pngFileName);
        if (!srcPngFile.exists) {
            throw new Error("Keycap/Mouse asset not found: " + srcPngFile.fsName + ". Please reinstall Keybind & Mouse Studio.");
        }
        var targetFile = mirrorFileToProjectAssets(srcPngFile);

        var assetsFolder = getStudioFolder(ASSETS_FOLDER_NAME);
        for (var i = 1; i <= app.project.numItems; i++) {
            var it = app.project.item(i);
            if ((it instanceof FootageItem) && (it.mainSource instanceof FileSource) && it.name === pngFileName) {
                if (it.footageMissing || !sameFilePath(it.file, targetFile)) {
                    try { it.replace(targetFile); } catch (e) {}
                }
                if (!it.footageMissing) {
                    return it;
                }
            }
        }

        var prevComp = getActiveComp();
        var io = new ImportOptions(targetFile);
        io.importAs = ImportAsType.FOOTAGE;
        var item = app.project.importFile(io);
        item.name = pngFileName;
        item.parentFolder = assetsFolder;
        try { item.selected = false; } catch (e2) {}
        if (prevComp) {
            try { prevComp.selected = true; } catch (e3) {}
        }
        return item;
    }

    function ensureSfxItem(index) {
        var fileName = SFX_FILES[index % SFX_FILES.length];
        var srcSfxFile = new File(getAssetsDir() + "/" + fileName);
        if (!srcSfxFile.exists) {
            srcSfxFile = new File(getAssetsDir() + "/Keyboard Press SFX.mp3");
            if (!srcSfxFile.exists) return null;
            fileName = srcSfxFile.name;
        }
        var targetFile = mirrorFileToProjectAssets(srcSfxFile);

        var existing = findFootageByName(fileName);
        if (existing) {
            if (existing.footageMissing || !sameFilePath(existing.file, targetFile)) {
                try { existing.replace(targetFile); } catch (e) {}
            }
            if (!existing.footageMissing) return existing;
        }

        var prevComp = getActiveComp();
        var io = new ImportOptions(targetFile);
        var item = app.project.importFile(io);
        item.parentFolder = getStudioFolder(SFX_FOLDER_NAME);
        try { item.selected = false; } catch (e2) {}
        if (prevComp) {
            try { prevComp.selected = true; } catch (e3) {}
        }
        return item;
    }

    // -------------------------------------------------------------------------
    // Procedural Keybind Creation (Zero .aep templates -> 100% Portable!)
    // -------------------------------------------------------------------------
    function safeCompKeyName(label) {
        var clean = String(label || "KEY")
            .replace(/\//g, "SLASH")
            .replace(/\\/g, "BSLASH")
            .replace(/:/g, "COLON")
            .replace(/\*/g, "STAR")
            .replace(/\?/g, "QMARK")
            .replace(/\"/g, "QUOTE")
            .replace(/</g, "LT")
            .replace(/>/g, "GT")
            .replace(/\|/g, "PIPE");
        if (!clean) clean = "KEY";
        return clean;
    }

    function computeFontSize(keyType, displayText) {
        var len = String(displayText).length;
        if (keyType === "normal") {
            if (len <= 1) return 24.05;
            if (len === 2) return 18.0;
            if (len === 3) return 13.5;
            return 10.5;
        }
        if (keyType === "wide") {
            if (len <= 5) return 12.66;
            if (len <= 7) return 10.5;
            if (len <= 9) return 8.6;
            return 7.2;
        }
        if (len <= 10) return 12.66;
        return 10.5;
    }

    function buildKeyCompFromScratch(compName, displayText, keyType, isDark, keysFolder) {
        var spec = KEY_SPECS[keyType] || KEY_SPECS.normal;
        var pngName = isDark ? spec.pngDark : spec.pngLight;
        var pngItem = ensurePngAsset(pngName);

        var prevComp = getActiveComp();
        var newComp = app.project.items.addComp(compName, 2471, 1080, 1.0, 600.0, 60.0);
        newComp.parentFolder = keysFolder;

        // Layer 2 (bottom): Crisp 32-bit RGBA Keycap PNG
        var bgLay = newComp.layers.add(pngItem);
        bgLay.name = "Keycap";
        bgLay.startTime = 0;
        bgLay.inPoint = 0;
        bgLay.outPoint = 600.0;

        // Layer 1 (top): Editable native TextLayer matching original Keybinds.aep typography
        var textLay = newComp.layers.addText(displayText);
        textLay.name = displayText;
        textLay.startTime = 0;
        textLay.inPoint = 0;
        textLay.outPoint = 600.0;

        var newFontSize = computeFontSize(keyType, displayText);
        var basePos = isDark ? spec.darkTextPos : spec.lightTextPos;
        var yAdjust = (spec.baseFontSize - newFontSize) * 1.35;
        var targetPos = [basePos[0], basePos[1] - yAdjust];

        var tp = textLay.property("ADBE Text Properties").property("ADBE Text Document");
        var td = tp.value;
        td.resetCharStyle();
        td.resetParagraphStyle();
        td.text = displayText;
        td.fontSize = newFontSize;
        td.applyFill = true;
        td.applyStroke = false;
        td.fillColor = isDark ? [0.96, 0.93, 0.86] : [0.22, 0.26, 0.22];
        td.tracking = -10;
        td.justification = ParagraphJustification.CENTER_JUSTIFY;
        try { td.font = "VALVEPulp-Bold"; } catch (eFont) {}
        tp.setValue(td);

        var tr = textLay.property("ADBE Transform Group");
        tr.property("ADBE Anchor Point").setValue([0, 0]);
        tr.property("ADBE Position").setValue(targetPos);
        tr.property("ADBE Scale").setValue([395.03, 395.03]);

        // Restore previous active comp selection
        try { newComp.selected = false; } catch (eS1) {}
        if (prevComp) {
            try { prevComp.selected = true; } catch (eS2) {}
        }
        return newComp;
    }

    function getOrCreateKeyPair(displayText, keyType) {
        var spec = KEY_SPECS[keyType] || KEY_SPECS.normal;
        var keysFolder = getStudioFolder(KEYS_FOLDER_NAME);

        // Clean up any legacy broken Templates folder from v1.0.0 so Project stays tidy
        var legacyTpl = findFolderIn(getStudioFolder(null), "Templates");
        if (legacyTpl) {
            // Check if any comp inside legacy Templates has missing footage
            var hasBrokenLegacy = false;
            for (var i = 1; i <= app.project.numItems; i++) {
                var it = app.project.item(i);
                if ((it instanceof FootageItem) && it.footageMissing) {
                    hasBrokenLegacy = true;
                    break;
                }
            }
            if (hasBrokenLegacy) {
                try { legacyTpl.remove(); } catch (eLeg) {}
            }
        }

        var safeName = safeCompKeyName(displayText);
        var lightName = "Keybind - " + safeName;
        var darkName = "Keybind - " + safeName + " Dark";

        var lightComp = findCompByName(lightName, keysFolder);
        var darkComp = findCompByName(darkName, keysFolder);

        // Auto-heal if an existing key comp came from an older broken version with missing footage
        if (lightComp && compHasMissingOrBrokenKeycap(lightComp)) {
            rebuildExistingCompWithPng(lightComp, displayText, keyType, false);
        }
        if (darkComp && compHasMissingOrBrokenKeycap(darkComp)) {
            rebuildExistingCompWithPng(darkComp, displayText, keyType, true);
        }

        if (!lightComp) {
            lightComp = buildKeyCompFromScratch(lightName, displayText, keyType, false, keysFolder);
        }
        if (!darkComp) {
            darkComp = buildKeyCompFromScratch(darkName, displayText, keyType, true, keysFolder);
        }

        return { light: lightComp, dark: darkComp, spec: spec };
    }

    function rebuildExistingCompWithPng(comp, displayText, keyType, isDark) {
        var spec = KEY_SPECS[keyType] || KEY_SPECS.normal;
        var pngItem = ensurePngAsset(isDark ? spec.pngDark : spec.pngLight);
        comp.duration = Math.max(comp.duration, 600.0);
        for (var l = comp.numLayers; l >= 1; l--) {
            if (!(comp.layer(l) instanceof TextLayer)) {
                comp.layer(l).remove();
            }
        }
        var bg = comp.layers.add(pngItem);
        bg.name = "Keycap";
        bg.moveToEnd();
        bg.startTime = 0;
        bg.inPoint = 0;
        bg.outPoint = comp.duration;
    }

    function detectKeyTypeFromComp(comp) {
        if (!comp) return "normal";
        var n = comp.name.toLowerCase();
        if (n.indexOf("space") !== -1) return "space";
        for (var l = 1; l <= comp.numLayers; l++) {
            var lay = comp.layer(l);
            if (lay instanceof TextLayer) {
                var p = lay.property("ADBE Transform Group").property("ADBE Position").value;
                if (p[0] > 1800) return "wide";
                if (p[0] < 1100) return "space";
                return "normal";
            }
        }
        return "normal";
    }

    function setEasyEase(prop, keyIdx, influence) {
        var inf = influence || 33.33;
        var ease = new KeyframeEase(0, inf);
        var val = prop.keyValue(keyIdx);
        var dims = (val instanceof Array) ? val.length : 1;
        var arr = [];
        for (var d = 0; d < dims; d++) arr.push(ease);
        prop.setTemporalEaseAtKey(keyIdx, arr, arr);
        prop.setInterpolationTypeAtKey(keyIdx, KeyframeInterpolationType.BEZIER, KeyframeInterpolationType.BEZIER);
    }

    function getRestingScale(layer) {
        var scProp = layer.property("ADBE Transform Group").property("ADBE Scale");
        if (scProp.numKeys === 0) {
            return scProp.value;
        }
        var best = scProp.keyValue(1);
        for (var k = 2; k <= scProp.numKeys; k++) {
            var v = scProp.keyValue(k);
            if (Math.abs(v[0]) > Math.abs(best[0])) {
                best = v;
            }
        }
        return best;
    }

    function addSfxAtTime(comp, t) {
        var idx = sfxToggleIndex % SFX_FILES.length;
        sfxToggleIndex = (sfxToggleIndex + 1) % SFX_FILES.length;
        var sfxItem = ensureSfxItem(idx);
        if (!sfxItem) return null;
        var lay = comp.layers.add(sfxItem);
        lay.name = "Key Click " + (idx + 1);
        lay.startTime = t;
        lay.label = 10; // Purple for audio
        lay.moveToEnd();
        return lay;
    }

    function findChildDarkLayers(comp, lightLayer) {
        var results = [];
        for (var i = 1; i <= comp.numLayers; i++) {
            var lay = comp.layer(i);
            if (lay.parent === lightLayer) {
                if (lay.name.indexOf("Dark") !== -1 || lay.name.indexOf("Pressed") !== -1) {
                    results.push(lay);
                }
            }
        }
        return results;
    }

    function createDarkChildLayer(comp, lightLayer, darkComp, keyType) {
        var spec = KEY_SPECS[keyType] || KEY_SPECS.normal;
        ensureCompDuration(darkComp, Math.max(comp.duration + 10, 600));
        var darkLay = comp.layers.add(darkComp);
        darkLay.moveBefore(lightLayer);
        darkLay.collapseTransformation = true;
        darkLay.label = lightLayer.label;
        darkLay.parent = lightLayer;
        var tr = darkLay.property("ADBE Transform Group");
        tr.property("ADBE Anchor Point").setValue(spec.darkAnchor);
        tr.property("ADBE Position").setValue(spec.darkLocalPos);
        tr.property("ADBE Scale").setValue([100, 100]);
        darkLay.startTime = lightLayer.startTime;
        return darkLay;
    }

    function applyKeyPressToLayer(comp, lightLayer, t, pressDur, depthFactor, addSfx) {
        if (!lightLayer || !lightLayer.source) return false;
        var keyType = detectKeyTypeFromComp(lightLayer.source);

        // Auto-heal lightLayer if its keycap was broken from an older version
        if ((lightLayer.source instanceof CompItem) && compHasMissingOrBrokenKeycap(lightLayer.source)) {
            var lbl = lightLayer.source.name.replace(/^Keybind - /, "");
            rebuildExistingCompWithPng(lightLayer.source, lbl, keyType, false);
        }

        // Find matching dark comp in project
        var darkCompName = lightLayer.source.name + " Dark";
        var darkComp = findCompAnywhere(darkCompName);
        if (!darkComp) {
            var existingChildren = findChildDarkLayers(comp, lightLayer);
            if (existingChildren.length > 0 && existingChildren[0].source) {
                darkComp = existingChildren[0].source;
            }
        }
        if (darkComp && (darkComp instanceof CompItem) && compHasMissingOrBrokenKeycap(darkComp)) {
            var dLbl = lightLayer.source.name.replace(/^Keybind - /, "");
            rebuildExistingCompWithPng(darkComp, dLbl, keyType, true);
        }

        // Reuse an unused KB_READY dark child if present, otherwise create a fresh dark trigger layer
        var darkLayer = null;
        var children = findChildDarkLayers(comp, lightLayer);
        for (var c = 0; c < children.length; c++) {
            if (children[c].comment === "KB_READY" || (!children[c].enabled && children[c].comment !== "KB_PRESSED")) {
                darkLayer = children[c];
                break;
            }
        }
        if (!darkLayer && darkComp) {
            darkLayer = createDarkChildLayer(comp, lightLayer, darkComp, keyType);
        }

        if (darkLayer) {
            ensureCompDuration(darkLayer.source, Math.max(comp.duration + 10, t + pressDur + 10));
            darkLayer.enabled = true;
            darkLayer.comment = "KB_PRESSED";
            darkLayer.startTime = t;
            darkLayer.inPoint = t;
            darkLayer.outPoint = t + pressDur;
        }

        var scProp = lightLayer.property("ADBE Transform Group").property("ADBE Scale");
        ensureCompDuration(lightLayer.source, Math.max(comp.duration + 10, t + pressDur * 2 + 10));
        if (lightLayer.startTime > t && scProp.numKeys === 0) {
            lightLayer.startTime = t;
        }
        if (lightLayer.inPoint > t && lightLayer.startTime <= t) {
            lightLayer.inPoint = t;
        }
        if (lightLayer.outPoint < t + pressDur * 2) {
            lightLayer.outPoint = Math.max(comp.duration, t + pressDur * 2 + 1);
        }

        // Apply 3-keyframe Scale zoom-out animation: base -> base*depth -> base
        var baseScale = getRestingScale(lightLayer);
        var pressedScale = [baseScale[0] * depthFactor, baseScale[1] * depthFactor];
        if (baseScale.length >= 3) pressedScale.push(baseScale[2]);

        var t1 = t;
        var t2 = t + pressDur;
        var t3 = t + pressDur * 2;

        for (var k = scProp.numKeys; k >= 1; k--) {
            var kt = scProp.keyTime(k);
            if (kt >= t1 - 0.005 && kt <= t3 + 0.005) {
                scProp.removeKey(k);
            }
        }

        scProp.setValueAtTime(t1, baseScale);
        scProp.setValueAtTime(t2, pressedScale);
        scProp.setValueAtTime(t3, baseScale);

        var idx1 = scProp.nearestKeyIndex(t1);
        var idx2 = scProp.nearestKeyIndex(t2);
        var idx3 = scProp.nearestKeyIndex(t3);
        setEasyEase(scProp, idx1, 33.33);
        setEasyEase(scProp, idx2, 33.33);
        setEasyEase(scProp, idx3, 33.33);

        if (addSfx) {
            addSfxAtTime(comp, t);
        }
        return true;
    }

    // -------------------------------------------------------------------------
    // Direct PNG Mouse Layer Builders (Zero .aep templates -> 100% Portable!)
    // -------------------------------------------------------------------------
    function isMouseBaseLayer(lay) {
        if (!lay) return false;
        var n = lay.name;
        return (
            n.indexOf("Left Click - Mouse") !== -1 ||
            n.indexOf("Right Click - Mouse") !== -1 ||
            n.indexOf("Wheel Click - Mouse") !== -1 ||
            n.indexOf("Scroll - Mouse") !== -1
        );
    }

    function resolveMainLayer(comp, lay) {
        if (!lay) return null;
        if (lay.parent) {
            var p = lay.parent;
            if (p.name.indexOf("Keybind - ") === 0 || isMouseBaseLayer(p)) {
                return p;
            }
        }
        return lay;
    }

    function addMouseClickFX(comp, mouseLayer, preset, t) {
        var f = 1.0 / 60.0;
        if (preset === "left") {
            var fxItemL = ensurePngAsset(MOUSE_PNGS.left_fx);
            var fxL = comp.layers.add(fxItemL);
            fxL.name = "Left Click - Click FX";
            fxL.moveBefore(mouseLayer);
            fxL.label = 13;
            fxL.parent = mouseLayer;
            fxL.startTime = t;
            fxL.inPoint = t;
            fxL.outPoint = t + 11 * f;
            var trL = fxL.property("ADBE Transform Group");
            trL.property("ADBE Anchor Point").setValue([1799.12, 901.84]);
            trL.property("ADBE Position").setValue([1659.76, 901.85]);
            var scL = trL.property("ADBE Scale");
            scL.setValueAtTime(t, [71.11, 71.11]);
            scL.setValueAtTime(t + 10 * f, [142.86, 142.86]);
            var opL = trL.property("ADBE Opacity");
            opL.setValueAtTime(t, 100);
            opL.setValueAtTime(t + 10 * f, 0);
            return fxL;
        }
        if (preset === "right") {
            var fxItemR = ensurePngAsset(MOUSE_PNGS.right_fx);
            var fxR = comp.layers.add(fxItemR);
            fxR.name = "Right Click - Click FX";
            fxR.moveBefore(mouseLayer);
            fxR.label = 8;
            fxR.parent = mouseLayer;
            fxR.startTime = t;
            fxR.inPoint = t;
            fxR.outPoint = t + 11 * f;
            var trR = fxR.property("ADBE Transform Group");
            trR.property("ADBE Anchor Point").setValue([1462.00, 879.01]);
            trR.property("ADBE Position").setValue([1806.30, 879.01]);
            var scR = trR.property("ADBE Scale");
            scR.setValueAtTime(t, [71.11, 71.11]);
            scR.setValueAtTime(t + 10 * f, [142.86, 142.86]);
            var opR = trR.property("ADBE Opacity");
            opR.setValueAtTime(t, 100);
            opR.setValueAtTime(t + 10 * f, 0);
            return fxR;
        }
        if (preset === "wheel") {
            var fxItemW = ensurePngAsset(MOUSE_PNGS.wheel_fx);
            var fxW = comp.layers.add(fxItemW);
            fxW.name = "Wheel Click - Click FX";
            fxW.moveBefore(mouseLayer);
            fxW.label = 9;
            fxW.parent = mouseLayer;
            fxW.startTime = t;
            fxW.inPoint = t;
            fxW.outPoint = t + 10 * f;
            var trW = fxW.property("ADBE Transform Group");
            trW.property("ADBE Anchor Point").setValue([1046.96, 923.03]);
            trW.property("ADBE Position").setValue([1046.96, 923.03]);
            var scW = trW.property("ADBE Scale");
            scW.setValueAtTime(t, [100, 100]);
            scW.setValueAtTime(t + 9 * f, [197, 197]);
            var opW = trW.property("ADBE Opacity");
            opW.setValueAtTime(t, 100);
            opW.setValueAtTime(t + 9 * f, 0);
            return fxW;
        }
        return null;
    }

    function addMousePressedLayer(comp, mouseLayer, preset, t, dur) {
        if (preset === "left") {
            var pItemL = ensurePngAsset(MOUSE_PNGS.left_pressed);
            var pL = comp.layers.add(pItemL);
            pL.name = "Left Click - Pressed";
            pL.moveBefore(mouseLayer);
            pL.label = 13;
            pL.parent = mouseLayer;
            pL.startTime = t;
            pL.inPoint = t;
            pL.outPoint = t + dur;
            var trL = pL.property("ADBE Transform Group");
            trL.property("ADBE Anchor Point").setValue([1739.94, 1015.61]);
            trL.property("ADBE Position").setValue([1739.94, 1015.61]);
            trL.property("ADBE Scale").setValue([100, 100]);
            return pL;
        }
        if (preset === "right") {
            var pItemR = ensurePngAsset(MOUSE_PNGS.right_pressed);
            var pR = comp.layers.add(pItemR);
            pR.name = "Right Click - Pressed";
            pR.moveBefore(mouseLayer);
            pR.label = 8;
            pR.parent = mouseLayer;
            pR.startTime = t;
            pR.inPoint = t;
            pR.outPoint = t + dur;
            var trR = pR.property("ADBE Transform Group");
            trR.property("ADBE Anchor Point").setValue([1390.01, 1019.48]);
            trR.property("ADBE Position").setValue([1734.31, 1019.48]);
            trR.property("ADBE Scale").setValue([100, 100]);
            return pR;
        }
        return null;
    }

    function addScrollArrow(comp, mouseLayer, direction, t) {
        var f = 1.0 / 60.0;
        var aItem = ensurePngAsset(MOUSE_PNGS.scroll_arrows);
        var lay = comp.layers.add(aItem);
        lay.name = (direction === "up") ? "Scroll - Arrows Up" : "Scroll - Arrows Down";
        lay.moveBefore(mouseLayer);
        lay.label = 11;
        lay.parent = mouseLayer;
        lay.startTime = t;
        lay.inPoint = t;
        lay.outPoint = t + 24 * f;
        var tr = lay.property("ADBE Transform Group");
        tr.property("ADBE Anchor Point").setValue([1235.50, 724.50]);
        var pos = tr.property("ADBE Position");
        var op = tr.property("ADBE Opacity");
        if (direction === "up") {
            tr.property("ADBE Scale").setValue([100, 100]);
            pos.setValueAtTime(t, [1235.50, 724.50]);
            pos.setValueAtTime(t + 24 * f, [1235.50, 591.93]);
        } else {
            tr.property("ADBE Scale").setValue([100, -100]);
            pos.setValueAtTime(t, [1235.50, 1145.27]);
            pos.setValueAtTime(t + 24 * f, [1235.50, 1277.83]);
        }
        op.setValueAtTime(t, 100);
        op.setValueAtTime(t + 24 * f, 0);
        return lay;
    }

    function triggerMouseClickOnLayer(comp, mouseLayer, t, addSfx) {
        var f = 1.0 / 60.0;
        var n = mouseLayer.name;
        var preset = "left";
        if (n.indexOf("Right Click") !== -1) preset = "right";
        else if (n.indexOf("Wheel Click") !== -1) preset = "wheel";
        else if (n.indexOf("Scroll") !== -1) preset = "scroll";

        if (preset === "left" || preset === "right") {
            var baseScale = getRestingScale(mouseLayer);
            var pressedScale = [baseScale[0] * 0.70, baseScale[1] * 0.70];
            if (baseScale.length >= 3) pressedScale.push(baseScale[2]);

            if (mouseLayer.outPoint < t + 21 * f) {
                mouseLayer.outPoint = Math.max(comp.duration, t + 21 * f + 0.5);
            }
            var scProp = mouseLayer.property("ADBE Transform Group").property("ADBE Scale");
            var t1 = t;
            var t2 = t + 10 * f;
            var t3 = t + 21 * f;
            for (var k = scProp.numKeys; k >= 1; k--) {
                var kt = scProp.keyTime(k);
                if (kt >= t1 - 0.005 && kt <= t3 + 0.005) scProp.removeKey(k);
            }
            scProp.setValueAtTime(t1, baseScale);
            scProp.setValueAtTime(t2, pressedScale);
            scProp.setValueAtTime(t3, baseScale);
            setEasyEase(scProp, scProp.nearestKeyIndex(t1), 33.33);
            setEasyEase(scProp, scProp.nearestKeyIndex(t2), 33.33);
            setEasyEase(scProp, scProp.nearestKeyIndex(t3), 33.33);

            addMousePressedLayer(comp, mouseLayer, preset, t, 10 * f);
            addMouseClickFX(comp, mouseLayer, preset, t);
        } else if (preset === "wheel") {
            addMouseClickFX(comp, mouseLayer, "wheel", t);
        } else if (preset === "scroll") {
            addScrollArrow(comp, mouseLayer, "up", t);
            addScrollArrow(comp, mouseLayer, "down", t + 37 * f);
        }

        if (addSfx) addSfxAtTime(comp, t);
        return true;
    }

    // -------------------------------------------------------------------------
    // PUBLIC API
    // -------------------------------------------------------------------------
    function insertKeybind(displayText, keyType, insertScale, autoPress, layoutMode, pressFrames, depthPct, addSfx) {
        var comp = getActiveComp();
        if (!comp) return fail("Open or select a composition in After Effects first.");

        app.beginUndoGroup("Keybind Studio: Insert " + displayText);
        try {
            var scaleVal = (typeof insertScale === "number" && insertScale > 5) ? insertScale : 100;
            var pressDur = ((typeof pressFrames === "number" && pressFrames > 0) ? pressFrames : 10) / 60.0;
            var depthFactor = ((typeof depthPct === "number" && depthPct > 10) ? depthPct : 75) / 100.0;
            var t = comp.time;

            var refLayer = null;
            if (layoutMode === "row" && comp.selectedLayers.length > 0) {
                refLayer = resolveMainLayer(comp, comp.selectedLayers[0]);
                if (refLayer && refLayer.name.indexOf("Keybind - ") !== 0) {
                    refLayer = null;
                }
            }

            var pair = getOrCreateKeyPair(displayText, keyType);
            var spec = pair.spec;
            ensureCompDuration(pair.light, Math.max(comp.duration + 10, 600));
            ensureCompDuration(pair.dark, Math.max(comp.duration + 10, 600));

            var targetPos = [comp.width / 2, comp.height / 2];
            if (refLayer) {
                var refPos = refLayer.property("ADBE Transform Group").property("ADBE Position").value;
                var refScale = refLayer.property("ADBE Transform Group").property("ADBE Scale").value;
                var refType = detectKeyTypeFromComp(refLayer.source);
                var refW = (KEY_SPECS[refType] ? KEY_SPECS[refType].approxWidth : 240) * (Math.abs(refScale[0]) / 100.0);
                var newW = spec.approxWidth * (scaleVal / 100.0);
                var gap = 28 * (scaleVal / 100.0);
                targetPos = [refPos[0] + (refW / 2) + (newW / 2) + gap, refPos[1]];
                scaleVal = Math.abs(refScale[0]);
            }

            for (var s = 1; s <= comp.numLayers; s++) {
                comp.layer(s).selected = false;
            }

            var lightLay = comp.layers.add(pair.light);
            lightLay.name = pair.light.name;
            lightLay.collapseTransformation = true;
            lightLay.label = 15;
            lightLay.startTime = t;
            lightLay.inPoint = t;
            lightLay.outPoint = comp.duration;
            var ltr = lightLay.property("ADBE Transform Group");
            ltr.property("ADBE Anchor Point").setValue(spec.lightAnchor);
            ltr.property("ADBE Position").setValue(targetPos);
            ltr.property("ADBE Scale").setValue([scaleVal, scaleVal]);

            var darkLay = createDarkChildLayer(comp, lightLay, pair.dark, keyType);
            darkLay.inPoint = t;
            darkLay.outPoint = t + pressDur;

            if (autoPress) {
                darkLay.comment = "KB_READY";
                applyKeyPressToLayer(comp, lightLay, t, pressDur, depthFactor, addSfx);
            } else {
                darkLay.enabled = false;
                darkLay.comment = "KB_READY";
            }

            lightLay.selected = true;
            app.endUndoGroup();
            return ok({
                key: displayText,
                keyType: keyType,
                layerName: lightLay.name,
                time: t
            });
        } catch (err) {
            app.endUndoGroup();
            return fail(err.toString() + " (line " + err.line + ")");
        }
    }

    function triggerPressSelected(pressFrames, depthPct, addSfx) {
        var comp = getActiveComp();
        if (!comp) return fail("No active composition in After Effects.");
        if (comp.selectedLayers.length === 0) {
            return fail("Select at least one Keybind (or Mouse) layer on the timeline.");
        }

        app.beginUndoGroup("Keybind Studio: Press / Zoom Out");
        try {
            var pressDur = ((typeof pressFrames === "number" && pressFrames > 0) ? pressFrames : 10) / 60.0;
            var depthFactor = ((typeof depthPct === "number" && depthPct > 10) ? depthPct : 75) / 100.0;
            var t = comp.time;

            var targets = [];
            for (var i = 0; i < comp.selectedLayers.length; i++) {
                var main = resolveMainLayer(comp, comp.selectedLayers[i]);
                if (!main) continue;
                var dup = false;
                for (var j = 0; j < targets.length; j++) {
                    if (targets[j] === main) { dup = true; break; }
                }
                if (!dup) targets.push(main);
            }

            var count = 0;
            for (var m = 0; m < targets.length; m++) {
                var lay = targets[m];
                if (isMouseBaseLayer(lay)) {
                    triggerMouseClickOnLayer(comp, lay, t, (m === 0) ? addSfx : false);
                    count++;
                } else {
                    applyKeyPressToLayer(comp, lay, t, pressDur, depthFactor, (m === 0) ? addSfx : false);
                    count++;
                }
            }

            for (var s = 1; s <= comp.numLayers; s++) comp.layer(s).selected = false;
            for (var r = 0; r < targets.length; r++) targets[r].selected = true;

            app.endUndoGroup();
            return ok({ count: count, time: t });
        } catch (err) {
            app.endUndoGroup();
            return fail(err.toString() + " (line " + err.line + ")");
        }
    }

    function extendHoldSelected(pressFrames) {
        var comp = getActiveComp();
        if (!comp) return fail("No active composition in After Effects.");
        if (comp.selectedLayers.length === 0) {
            return fail("Select a Keybind (or Mouse) layer to extend its hold duration.");
        }

        app.beginUndoGroup("Keybind Studio: Extend Key Hold");
        try {
            var defaultDur = ((typeof pressFrames === "number" && pressFrames > 0) ? pressFrames : 10) / 60.0;
            var tTarget = comp.time;
            var eps = comp.frameDuration * 0.5;

            var targets = [];
            for (var i = 0; i < comp.selectedLayers.length; i++) {
                var main = resolveMainLayer(comp, comp.selectedLayers[i]);
                if (!main) continue;
                var dup = false;
                for (var j = 0; j < targets.length; j++) {
                    if (targets[j] === main) { dup = true; break; }
                }
                if (!dup) targets.push(main);
            }

            var extendedCount = 0;
            var lastReason = "";

            for (var m = 0; m < targets.length; m++) {
                var lay = targets[m];
                var scProp = lay.property("ADBE Transform Group").property("ADBE Scale");
                if (scProp.numKeys < 3) {
                    lastReason = "Layer '" + lay.name + "' has no press animation yet. Click 'Press' first.";
                    continue;
                }

                var keys = [];
                for (var k = 1; k <= scProp.numKeys; k++) {
                    keys.push({
                        idx: k,
                        t: scProp.keyTime(k),
                        v: scProp.keyValue(k)
                    });
                }

                var clusters = [];
                var p = 0;
                while (p <= keys.length - 3) {
                    var kA = keys[p];
                    var kB = keys[p + 1];
                    var kC = keys[p + 2];
                    var isDip = Math.abs(kB.v[0]) < Math.abs(kA.v[0]) * 0.95;
                    if (isDip) {
                        var isHold4 = (p + 3 < keys.length) &&
                            (Math.abs(kC.v[0] - kB.v[0]) < 0.5) &&
                            (Math.abs(keys[p + 3].v[0]) > Math.abs(kB.v[0]) * 1.05);
                        if (isHold4) {
                            clusters.push({ kStart: kA, kDown: kB, kHold: kC, kEnd: keys[p + 3], is4: true });
                            p += 4;
                            continue;
                        }
                        var isTap3 = Math.abs(kC.v[0]) > Math.abs(kB.v[0]) * 1.05;
                        if (isTap3) {
                            clusters.push({ kStart: kA, kDown: kB, kHold: null, kEnd: kC, is4: false });
                            p += 3;
                            continue;
                        }
                    }
                    p++;
                }

                if (clusters.length === 0) {
                    lastReason = "No press cycle found on '" + lay.name + "'.";
                    continue;
                }

                var chosen = null;
                for (var c = clusters.length - 1; c >= 0; c--) {
                    if (clusters[c].kStart.t < tTarget - eps) {
                        chosen = clusters[c];
                        break;
                    }
                }
                if (!chosen) {
                    lastReason = "Move the playhead AFTER the start of the press animation to extend.";
                    continue;
                }
                if (tTarget < chosen.kDown.t - eps) {
                    lastReason = "Move the playhead past the pressed-down keyframe to extend.";
                    continue;
                }

                var baseVal = chosen.kStart.v;
                var pressedVal = chosen.kDown.v;
                var releaseDur = chosen.is4
                    ? (chosen.kEnd.t - chosen.kHold.t)
                    : (chosen.kEnd.t - chosen.kDown.t);
                if (releaseDur < comp.frameDuration) releaseDur = defaultDur;

                if (chosen.is4) {
                    scProp.removeKey(chosen.kEnd.idx);
                    scProp.removeKey(chosen.kHold.idx);
                } else {
                    scProp.removeKey(chosen.kEnd.idx);
                }

                var newEndTime = tTarget + releaseDur;
                var needHoldKey = (tTarget > chosen.kDown.t + eps);

                if (needHoldKey) {
                    scProp.setValueAtTime(tTarget, pressedVal);
                    scProp.setValueAtTime(newEndTime, baseVal);
                    setEasyEase(scProp, scProp.nearestKeyIndex(chosen.kDown.t), 33.33);
                    setEasyEase(scProp, scProp.nearestKeyIndex(tTarget), 33.33);
                    setEasyEase(scProp, scProp.nearestKeyIndex(newEndTime), 33.33);
                } else {
                    newEndTime = chosen.kDown.t + releaseDur;
                    scProp.setValueAtTime(newEndTime, baseVal);
                    setEasyEase(scProp, scProp.nearestKeyIndex(newEndTime), 33.33);
                }

                if (lay.outPoint < newEndTime) {
                    if (lay.source instanceof CompItem) {
                        ensureCompDuration(lay.source, Math.max(comp.duration + 10, newEndTime + 5));
                    }
                    lay.outPoint = Math.max(comp.duration, newEndTime + 0.5);
                }

                var darkChildren = findChildDarkLayers(comp, lay);
                var bestDark = null;
                var bestDist = 999999;
                for (var d = 0; d < darkChildren.length; d++) {
                    var dist = Math.abs(darkChildren[d].inPoint - chosen.kStart.t);
                    if (dist < bestDist) {
                        bestDist = dist;
                        bestDark = darkChildren[d];
                    }
                }
                if (bestDark) {
                    if (bestDark.source instanceof CompItem) {
                        ensureCompDuration(bestDark.source, Math.max(comp.duration + 10, tTarget + 10));
                    }
                    bestDark.enabled = true;
                    var finalDarkOut = needHoldKey ? tTarget : chosen.kDown.t;
                    if (finalDarkOut <= bestDark.inPoint) {
                        finalDarkOut = bestDark.inPoint + comp.frameDuration;
                    }
                    bestDark.outPoint = finalDarkOut;
                }

                extendedCount++;
            }

            app.endUndoGroup();
            if (extendedCount === 0) {
                return fail(lastReason || "Could not extend current selection.");
            }
            return ok({ count: extendedCount, holdUntil: tTarget });
        } catch (err) {
            app.endUndoGroup();
            return fail(err.toString() + " (line " + err.line + ")");
        }
    }

    function clearPressAnimation() {
        var comp = getActiveComp();
        if (!comp) return fail("No active composition.");
        if (comp.selectedLayers.length === 0) return fail("Select a key layer first.");

        app.beginUndoGroup("Keybind Studio: Clear Animation");
        try {
            var targets = [];
            for (var i = 0; i < comp.selectedLayers.length; i++) {
                var main = resolveMainLayer(comp, comp.selectedLayers[i]);
                if (!main) continue;
                var dup = false;
                for (var j = 0; j < targets.length; j++) {
                    if (targets[j] === main) { dup = true; break; }
                }
                if (!dup) targets.push(main);
            }

            for (var m = 0; m < targets.length; m++) {
                var lay = targets[m];
                var scProp = lay.property("ADBE Transform Group").property("ADBE Scale");
                var rest = getRestingScale(lay);
                while (scProp.numKeys > 0) scProp.removeKey(1);
                scProp.setValue(rest);

                var darkChildren = findChildDarkLayers(comp, lay);
                for (var d = darkChildren.length - 1; d >= 0; d--) {
                    if (d === 0) {
                        darkChildren[d].enabled = false;
                        darkChildren[d].comment = "KB_READY";
                    } else {
                        darkChildren[d].remove();
                    }
                }
            }

            app.endUndoGroup();
            return ok({ count: targets.length });
        } catch (err) {
            app.endUndoGroup();
            return fail(err.toString());
        }
    }

    function importMousePreset(presetType, mouseScale, addSfx) {
        var comp = getActiveComp();
        if (!comp) return fail("Open or select a composition in After Effects first.");

        app.beginUndoGroup("Keybind Studio: Mouse " + presetType);
        try {
            var t = comp.time;
            var f = 1.0 / 60.0;
            var scaleVal = (typeof mouseScale === "number" && mouseScale > 5) ? mouseScale : 45;
            var center = [comp.width / 2, comp.height / 2];

            for (var s = 1; s <= comp.numLayers; s++) comp.layer(s).selected = false;

            var mouseLay = null;

            if (presetType === "left") {
                var mItemL = ensurePngAsset(MOUSE_PNGS.base);
                mouseLay = comp.layers.add(mItemL);
                mouseLay.name = "Left Click - Mouse";
                mouseLay.label = 13; // Pink
                mouseLay.startTime = t;
                mouseLay.inPoint = t;
                mouseLay.outPoint = comp.duration;
                var trL = mouseLay.property("ADBE Transform Group");
                trL.property("ADBE Anchor Point").setValue([1733.52, 1018.18]);
                trL.property("ADBE Position").setValue(center);
                trL.property("ADBE Scale").setValue([scaleVal, scaleVal]);
                triggerMouseClickOnLayer(comp, mouseLay, t, addSfx);
            } else if (presetType === "right") {
                var mItemR = ensurePngAsset(MOUSE_PNGS.base);
                mouseLay = comp.layers.add(mItemR);
                mouseLay.name = "Right Click - Mouse";
                mouseLay.label = 8; // Blue
                mouseLay.startTime = t;
                mouseLay.inPoint = t;
                mouseLay.outPoint = comp.duration;
                var trR = mouseLay.property("ADBE Transform Group");
                trR.property("ADBE Anchor Point").setValue([1735.57, 1019.48]);
                trR.property("ADBE Position").setValue(center);
                trR.property("ADBE Scale").setValue([scaleVal, scaleVal]);
                triggerMouseClickOnLayer(comp, mouseLay, t, addSfx);
            } else if (presetType === "wheel") {
                var mItemW = ensurePngAsset(MOUSE_PNGS.wheel_mouse);
                mouseLay = comp.layers.add(mItemW);
                mouseLay.name = "Wheel Click - Mouse";
                mouseLay.label = 9; // Green
                mouseLay.startTime = t;
                mouseLay.inPoint = t;
                mouseLay.outPoint = comp.duration;
                var trW = mouseLay.property("ADBE Transform Group");
                trW.property("ADBE Anchor Point").setValue([1031.82, 1015.97]);
                trW.property("ADBE Position").setValue(center);
                trW.property("ADBE Scale").setValue([scaleVal, scaleVal]);
                addMouseClickFX(comp, mouseLay, "wheel", t);
                if (addSfx) addSfxAtTime(comp, t);
            } else if (presetType === "scroll" || presetType === "scroll_up" || presetType === "scroll_down") {
                var mItemS = ensurePngAsset(MOUSE_PNGS.scroll_mouse);
                mouseLay = comp.layers.add(mItemS);
                mouseLay.name = "Scroll - Mouse";
                mouseLay.label = 11; // Orange
                mouseLay.startTime = t;
                mouseLay.inPoint = t;
                mouseLay.outPoint = comp.duration;
                var trS = mouseLay.property("ADBE Transform Group");
                trS.property("ADBE Anchor Point").setValue([1235.50, 724.50]);
                trS.property("ADBE Position").setValue(center);
                trS.property("ADBE Scale").setValue([scaleVal, scaleVal]);
                if (presetType === "scroll") {
                    addScrollArrow(comp, mouseLay, "up", t);
                    addScrollArrow(comp, mouseLay, "down", t + 37 * f);
                } else if (presetType === "scroll_up") {
                    addScrollArrow(comp, mouseLay, "up", t);
                } else {
                    addScrollArrow(comp, mouseLay, "down", t);
                }
                if (addSfx) addSfxAtTime(comp, t);
            } else {
                throw new Error("Unknown mouse preset: " + presetType);
            }

            if (mouseLay) mouseLay.selected = true;
            app.endUndoGroup();
            return ok({ preset: presetType, layerName: mouseLay ? mouseLay.name : "", time: t });
        } catch (err) {
            app.endUndoGroup();
            return fail(err.toString() + " (line " + err.line + ")");
        }
    }

    function getContextStatus() {
        var comp = getActiveComp();
        if (!comp) {
            return ok({ hasComp: false, compName: "", selectedCount: 0, selectedName: "", time: 0 });
        }
        var selName = "";
        if (comp.selectedLayers.length > 0) {
            var main = resolveMainLayer(comp, comp.selectedLayers[0]);
            selName = main ? main.name : comp.selectedLayers[0].name;
        }
        return ok({
            hasComp: true,
            compName: comp.name,
            selectedCount: comp.selectedLayers.length,
            selectedName: selName,
            time: Math.round(comp.time * 100) / 100
        });
    }

    function syncAssetsToProject() {
        var projAssets = getProjectAssetsFolder();
        if (!projAssets) {
            return fail("Save your After Effects project (.aep) first so the plugin can create the 'assets' folder next to it.");
        }

        app.beginUndoGroup("Keybind Studio: Sync Assets to Project");
        try {
            var assetsDir = getAssetsDir();
            var healedComps = 0;
            var syncedFiles = 0;

            // 1. Heal any legacy PSD-based Keybind comps in the project -> swap to project-local PNGs
            var keyComps = [];
            for (var i = 1; i <= app.project.numItems; i++) {
                var it = app.project.item(i);
                if ((it instanceof CompItem) && it.name.indexOf("Keybind - ") === 0) {
                    keyComps.push(it);
                }
            }
            for (var k = 0; k < keyComps.length; k++) {
                var kc = keyComps[k];
                // Check if this key comp uses legacy PSD precomps or missing footage
                var usesLegacy = compHasMissingOrBrokenKeycap(kc);
                if (!usesLegacy) {
                    for (var l = 1; l <= kc.numLayers; l++) {
                        var s = kc.layer(l).source;
                        if (s && (s instanceof CompItem) && s.name.indexOf("SC - Deadlock") !== -1) {
                            usesLegacy = true;
                            break;
                        }
                    }
                }
                if (usesLegacy) {
                    var isDark = kc.name.indexOf(" Dark") !== -1;
                    var keyType = detectKeyTypeFromComp(kc);
                    var lbl = kc.name.replace(/^Keybind - /, "").replace(/ Dark$/, "");
                    rebuildExistingCompWithPng(kc, lbl, keyType, isDark);
                    healedComps++;
                }
            }

            // 1b. Heal any legacy PSD-based Mouse precomps from v1.0.0 -> swap to project-local PNGs
            var legacyMouseMap = {
                "Left Click | Click FX":  MOUSE_PNGS.left_fx,
                "Left Click | Pressed":   MOUSE_PNGS.left_pressed,
                "Right Click | Click FX": MOUSE_PNGS.right_fx,
                "Right Click | Mouse":    MOUSE_PNGS.base,
                "Right Click | Pressed":  MOUSE_PNGS.right_pressed,
                "Wheel Click | Click FX": MOUSE_PNGS.wheel_fx,
                "Wheel Click | Mouse":    MOUSE_PNGS.wheel_mouse,
                "Scroll | Arrows 2":      MOUSE_PNGS.scroll_arrows,
                "Scroll | Mouse":         MOUSE_PNGS.scroll_mouse
            };
            var mouseComps = [];
            for (var mi = 1; mi <= app.project.numItems; mi++) {
                var mit = app.project.item(mi);
                if ((mit instanceof CompItem) && legacyMouseMap.hasOwnProperty(mit.name)) {
                    mouseComps.push(mit);
                }
            }
            for (var mcIdx = 0; mcIdx < mouseComps.length; mcIdx++) {
                var mc = mouseComps[mcIdx];
                var pngFileName = legacyMouseMap[mc.name];
                var mPngItem = ensurePngAsset(pngFileName);
                mc.duration = Math.max(mc.duration, 600.0);
                for (var ml = mc.numLayers; ml >= 1; ml--) {
                    mc.layer(ml).remove();
                }
                var newMLay = mc.layers.add(mPngItem);
                newMLay.name = mc.name;
                newMLay.startTime = 0;
                newMLay.inPoint = 0;
                newMLay.outPoint = mc.duration;
                healedComps++;
            }

            // 2. Relink ALL studio PNGs & WAVs in the project to <ProjectRoot>/assets/
            for (var f = 1; f <= app.project.numItems; f++) {
                var fi = app.project.item(f);
                if ((fi instanceof FootageItem) && (fi.mainSource instanceof FileSource)) {
                    var fname = fi.name;
                    var srcCandidate = null;
                    if (fname && fname.toLowerCase().indexOf(".png") !== -1) {
                        var pFile = new File(assetsDir + "/png/" + fname);
                        if (pFile.exists) srcCandidate = pFile;
                    } else if (fname && (fname.toLowerCase().indexOf(".wav") !== -1 || fname.toLowerCase().indexOf(".mp3") !== -1)) {
                        var aFile = new File(assetsDir + "/" + fname);
                        if (aFile.exists) srcCandidate = aFile;
                    }
                    if (srcCandidate) {
                        var localCopy = mirrorFileToProjectAssets(srcCandidate);
                        if (fi.footageMissing || !sameFilePath(fi.file, localCopy)) {
                            try {
                                fi.replace(localCopy);
                                syncedFiles++;
                            } catch (eRep) {}
                        }
                    }
                }
            }

            // 3. Clean up unused legacy PSD footage & old Templates folder
            var studioRoot = findFolderIn(app.project.rootFolder, ROOT_FOLDER_NAME);
            if (studioRoot) {
                var oldTpl = findFolderIn(studioRoot, "Templates");
                if (oldTpl) {
                    try { oldTpl.remove(); } catch (eRem) {}
                }
            }
            for (var u = app.project.numItems; u >= 1; u--) {
                var ui = app.project.item(u);
                if (ui instanceof FootageItem) {
                    var un = String(ui.name || "");
                    if ((un.indexOf("SC - Deadlock - Keybinds Deliverable.psd") !== -1 || un.indexOf("SC - Deadlock - Mouse Keybinds.psd") !== -1) && ui.usedIn.length === 0) {
                        try { ui.remove(); } catch (eU) {}
                    }
                }
            }

            app.endUndoGroup();
            return ok({
                assetsPath: cleanPath(projAssets.fsName),
                healedComps: healedComps,
                syncedFiles: syncedFiles
            });
        } catch (err) {
            app.endUndoGroup();
            return fail(err.toString() + " (line " + err.line + ")");
        }
    }

    return {
        setExtensionPath: setExtensionPath,
        insertKeybind: insertKeybind,
        triggerPressSelected: triggerPressSelected,
        extendHoldSelected: extendHoldSelected,
        clearPressAnimation: clearPressAnimation,
        importMousePreset: importMousePreset,
        syncAssetsToProject: syncAssetsToProject,
        getContextStatus: getContextStatus
    };
})();
