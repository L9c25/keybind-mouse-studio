// Keybind & Mouse Studio - After Effects ExtendScript Host Engine (ES3 Safe)
// Compatible with After Effects CC 2020 - 2027+

var KMS = (function () {
    var EXTENSION_PATH = "";

    var ROOT_FOLDER_NAME = "_KeybindStudio";
    var TPL_FOLDER_NAME = "Templates";
    var KEYS_FOLDER_NAME = "Keys";
    var MOUSE_FOLDER_NAME = "Mouse";
    var SFX_FOLDER_NAME = "SFX";
    var SFX_FILES = ["Key_Click_1.wav", "Key_Click_2.wav"];
    var sfxToggleIndex = 0;

    var KEY_SPECS = {
        normal: {
            tplLight: "TPL - Normal",
            tplDark: "TPL - Normal Dark",
            fallbackLight: "Keybind - W",
            fallbackDark: "Keybind - W Dark",
            lightAnchor: [1248.51, 424.00],
            darkAnchor: [1248.75, 645.50],
            darkLocalPos: [1248.61, 424.50],
            lightTextPos: [1248.90, 445.08],
            darkTextPos: [1248.90, 666.08],
            baseFontSize: 24.05,
            approxWidth: 240
        },
        wide: {
            tplLight: "TPL - Wide",
            tplDark: "TPL - Wide Dark",
            fallbackLight: "Keybind - Shift",
            fallbackDark: "Keybind - Shift Dark",
            lightAnchor: [2031.25, 422.00],
            darkAnchor: [2031.00, 643.00],
            darkLocalPos: [2031.00, 422.00],
            lightTextPos: [2031.12, 429.68],
            darkTextPos: [2031.12, 650.68],
            baseFontSize: 12.66,
            approxWidth: 360
        },
        space: {
            tplLight: "TPL - Space",
            tplDark: "TPL - Space Dark",
            fallbackLight: "Keybind - Space",
            fallbackDark: "Keybind - Space Dark",
            lightAnchor: [989.25, 424.50],
            darkAnchor: [989.00, 645.50],
            darkLocalPos: [989.00, 424.50],
            lightTextPos: [989.00, 430.08],
            darkTextPos: [989.00, 650.68],
            baseFontSize: 12.66,
            approxWidth: 860
        }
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
    // Project / Folder / Comp helpers
    // -------------------------------------------------------------------------
    function setExtensionPath(p) {
        EXTENSION_PATH = String(p || "").replace(/\\/g, "/");
        return ok({ path: EXTENSION_PATH });
    }

    function getAssetsDir() {
        var base = EXTENSION_PATH;
        if (!base) {
            // Fallback relative to this jsx file: <ext>/host/index.jsx -> <ext>
            var thisFile = new File($.fileName);
            base = thisFile.parent.parent.fsName.replace(/\\/g, "/");
        }
        return base + "/assets";
    }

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
            if (it instanceof CompItem && it.name === name) {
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

    function importProjectIntoFolder(aepPath, targetFolder) {
        var f = new File(aepPath);
        if (!f.exists) {
            throw new Error("Template file not found: " + aepPath);
        }
        var prevComp = getActiveComp();
        var io = new ImportOptions(f);
        io.importAs = ImportAsType.PROJECT;
        var importedFolder = app.project.importFile(io);
        if (importedFolder) {
            importedFolder.parentFolder = targetFolder;
            try { importedFolder.selected = false; } catch (e) {}
        }
        if (prevComp) {
            try { prevComp.selected = true; } catch (e2) {}
        }
        return importedFolder;
    }

    function relinkStudioPngs() {
        var pngDir = getAssetsDir() + "/png";
        var fixed = 0;
        for (var i = 1; i <= app.project.numItems; i++) {
            var it = app.project.item(i);
            if ((it instanceof FootageItem) && (it.mainSource instanceof FileSource)) {
                var fname = it.name;
                if (fname && fname.toLowerCase().indexOf(".png") !== -1) {
                    var target = new File(pngDir + "/" + fname);
                    if (target.exists) {
                        var needsRelink = it.footageMissing;
                        if (!needsRelink && it.file) {
                            var cur = String(it.file.fsName).replace(/\\/g, "/").toLowerCase();
                            var want = String(target.fsName).replace(/\\/g, "/").toLowerCase();
                            if (cur !== want) needsRelink = true;
                        }
                        if (needsRelink) {
                            try {
                                it.replace(target);
                                fixed++;
                            } catch (e) {}
                        }
                    }
                }
            }
        }
        return fixed;
    }

    function compHasMissingFootage(comp, depth) {
        if (!comp || !(comp instanceof CompItem) || (depth || 0) > 4) return false;
        for (var l = 1; l <= comp.numLayers; l++) {
            var src = comp.layer(l).source;
            if (!src) continue;
            if (src instanceof FootageItem) {
                if (src.footageMissing) return true;
            } else if (src instanceof CompItem) {
                if (compHasMissingFootage(src, (depth || 0) + 1)) return true;
            }
        }
        return false;
    }

    function ensureKeybindTemplates() {
        relinkStudioPngs();
        var specN = KEY_SPECS.normal;
        var existingTpl = findCompAnywhere(specN.tplLight) || findCompAnywhere(specN.fallbackLight);
        // Auto-heal old projects that imported broken PSD-based templates
        if (existingTpl && compHasMissingFootage(existingTpl, 0)) {
            var oldTplFolder = findFolderIn(getStudioFolder(null), TPL_FOLDER_NAME);
            if (oldTplFolder) {
                try { oldTplFolder.remove(); } catch (e) {}
            }
            existingTpl = null;
        }
        if (!existingTpl) {
            var tplFolder = getStudioFolder(TPL_FOLDER_NAME);
            importProjectIntoFolder(getAssetsDir() + "/Keybinds_Master.aep", tplFolder);
            relinkStudioPngs();
        }
        return true;
    }

    function ensureMouseTemplates() {
        relinkStudioPngs();
        var existingMouse = findCompAnywhere("Right Click | Mouse");
        var hasAll = existingMouse && findCompAnywhere("Scroll | Mouse") && findCompAnywhere("Wheel Click | Mouse");
        // Auto-heal old projects that imported broken PSD-based mouse templates
        if (hasAll && compHasMissingFootage(existingMouse, 0)) {
            var oldMouseFolder = findFolderIn(getStudioFolder(null), MOUSE_FOLDER_NAME);
            if (oldMouseFolder) {
                try { oldMouseFolder.remove(); } catch (e) {}
            }
            hasAll = false;
        }
        if (!hasAll) {
            var mouseFolder = getStudioFolder(MOUSE_FOLDER_NAME);
            importProjectIntoFolder(getAssetsDir() + "/Mouse_Master.aep", mouseFolder);
            relinkStudioPngs();
        }
        return true;
    }

    function ensureSfxItem(index) {
        var fileName = SFX_FILES[index % SFX_FILES.length];
        var existing = findFootageByName(fileName);
        if (existing) return existing;
        var sfxFile = new File(getAssetsDir() + "/" + fileName);
        if (!sfxFile.exists) {
            // Legacy fallback
            sfxFile = new File(getAssetsDir() + "/Keyboard Press SFX.mp3");
            if (!sfxFile.exists) return null;
        }
        var prevComp = getActiveComp();
        var io = new ImportOptions(sfxFile);
        var item = app.project.importFile(io);
        item.parentFolder = getStudioFolder(SFX_FOLDER_NAME);
        try { item.selected = false; } catch (e) {}
        if (prevComp) {
            try { prevComp.selected = true; } catch (e2) {}
        }
        return item;
    }

    // -------------------------------------------------------------------------
    // Smart Keybind Creation / Deduplication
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
        // space
        if (len <= 10) return 12.66;
        return 10.5;
    }

    function updateCompText(comp, displayText, keyType, isDark) {
        var spec = KEY_SPECS[keyType] || KEY_SPECS.normal;
        var newFontSize = computeFontSize(keyType, displayText);
        var basePos = isDark ? spec.darkTextPos : spec.lightTextPos;
        var yAdjust = (spec.baseFontSize - newFontSize) * 1.35;
        var targetPos = [basePos[0], basePos[1] - yAdjust];

        for (var l = 1; l <= comp.numLayers; l++) {
            var lay = comp.layer(l);
            if (lay instanceof TextLayer) {
                var tp = lay.property("ADBE Text Properties").property("ADBE Text Document");
                var td = tp.value;
                td.text = displayText;
                td.fontSize = newFontSize;
                td.justification = ParagraphJustification.CENTER_JUSTIFY;
                tp.setValue(td);
                var tr = lay.property("ADBE Transform Group");
                tr.property("ADBE Anchor Point").setValue([0, 0]);
                tr.property("ADBE Position").setValue(targetPos);
                lay.name = displayText;
                return true;
            }
        }
        return false;
    }

    function getOrCreateKeyPair(displayText, keyType) {
        ensureKeybindTemplates();
        var spec = KEY_SPECS[keyType] || KEY_SPECS.normal;
        var keysFolder = getStudioFolder(KEYS_FOLDER_NAME);

        var safeName = safeCompKeyName(displayText);
        var lightName = "Keybind - " + safeName;
        var darkName = "Keybind - " + safeName + " Dark";

        var lightComp = findCompByName(lightName, keysFolder);
        var darkComp = findCompByName(darkName, keysFolder);

        // If an existing key comp from an older version has missing PSD footage, rebuild it cleanly
        if (lightComp && compHasMissingFootage(lightComp, 0)) {
            try { lightComp.remove(); } catch (eL) {}
            lightComp = null;
        }
        if (darkComp && compHasMissingFootage(darkComp, 0)) {
            try { darkComp.remove(); } catch (eD) {}
            darkComp = null;
        }

        if (!lightComp) {
            var tplL = findCompAnywhere(spec.tplLight) || findCompAnywhere(spec.fallbackLight);
            if (!tplL) throw new Error("Template not found: " + spec.tplLight);
            lightComp = tplL.duplicate();
            lightComp.name = lightName;
            lightComp.parentFolder = keysFolder;
            updateCompText(lightComp, displayText, keyType, false);
        }

        if (!darkComp) {
            var tplD = findCompAnywhere(spec.tplDark) || findCompAnywhere(spec.fallbackDark);
            if (!tplD) throw new Error("Dark template not found: " + spec.tplDark);
            darkComp = tplD.duplicate();
            darkComp.name = darkName;
            darkComp.parentFolder = keysFolder;
            updateCompText(darkComp, displayText, keyType, true);
        }

        return { light: lightComp, dark: darkComp, spec: spec };
    }

    function detectKeyTypeFromComp(comp) {
        if (!comp) return "normal";
        var n = comp.name.toLowerCase();
        if (n.indexOf("space") !== -1) return "space";
        // Check inner text layer position to know exact template geometry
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
        // Take the maximum X/Y scale across existing keys (resting scale is the un-pressed scale)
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

        // Find matching dark comp in project
        var darkCompName = lightLayer.source.name + " Dark";
        var darkComp = findCompAnywhere(darkCompName);
        if (!darkComp) {
            // Fallback: check existing dark child
            var existingChildren = findChildDarkLayers(comp, lightLayer);
            if (existingChildren.length > 0 && existingChildren[0].source) {
                darkComp = existingChildren[0].source;
            }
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

        // Ensure lightLayer covers the full animation without shifting existing keyframes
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

        // Clear any conflicting keys inside [t1 - 0.005, t3 + 0.005]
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
    // Mouse Click / FX Repeat Helpers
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
            var fxCompL = findCompAnywhere("Left Click | Click FX");
            if (!fxCompL) return null;
            ensureCompDuration(fxCompL, Math.max(comp.duration + 10, 600));
            var fxL = comp.layers.add(fxCompL);
            fxL.name = "Left Click - Click FX";
            fxL.moveBefore(mouseLayer);
            fxL.collapseTransformation = true;
            fxL.label = 13;
            fxL.parent = mouseLayer;
            // Set startTime / inPoint / outPoint BEFORE setting keyframes!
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
            var fxCompR = findCompAnywhere("Right Click | Click FX");
            if (!fxCompR) return null;
            ensureCompDuration(fxCompR, Math.max(comp.duration + 10, 600));
            var fxR = comp.layers.add(fxCompR);
            fxR.name = "Right Click - Click FX";
            fxR.moveBefore(mouseLayer);
            fxR.collapseTransformation = true;
            fxR.label = 8;
            fxR.parent = mouseLayer;
            // Set startTime / inPoint / outPoint BEFORE setting keyframes!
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
            var fxCompW = findCompAnywhere("Wheel Click | Click FX");
            if (!fxCompW) return null;
            ensureCompDuration(fxCompW, Math.max(comp.duration + 10, 600));
            var fxW = comp.layers.add(fxCompW);
            fxW.name = "Wheel Click - Click FX";
            fxW.moveBefore(mouseLayer);
            fxW.collapseTransformation = true;
            fxW.label = 9;
            fxW.parent = mouseLayer;
            // Set startTime / inPoint / outPoint BEFORE setting keyframes!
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
            var pCompL = findCompAnywhere("Left Click | Pressed");
            if (!pCompL) return null;
            ensureCompDuration(pCompL, Math.max(comp.duration + 10, 600));
            var pL = comp.layers.add(pCompL);
            pL.name = "Left Click - Pressed";
            pL.moveBefore(mouseLayer);
            pL.collapseTransformation = true;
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
            var pCompR = findCompAnywhere("Right Click | Pressed");
            if (!pCompR) return null;
            ensureCompDuration(pCompR, Math.max(comp.duration + 10, 600));
            var pR = comp.layers.add(pCompR);
            pR.name = "Right Click - Pressed";
            pR.moveBefore(mouseLayer);
            pR.collapseTransformation = true;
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
        var aComp = findCompAnywhere("Scroll | Arrows 2");
        if (!aComp) return null;
        ensureCompDuration(aComp, Math.max(comp.duration + 10, 600));
        var lay = comp.layers.add(aComp);
        lay.name = (direction === "up") ? "Scroll - Arrows Up" : "Scroll - Arrows Down";
        lay.moveBefore(mouseLayer);
        lay.collapseTransformation = true;
        lay.label = 11;
        lay.parent = mouseLayer;
        // Set startTime / inPoint / outPoint BEFORE setting keyframes!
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
                ensureCompDuration(mouseLayer.source, Math.max(comp.duration + 10, t + 10));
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

            // Check previous selected keybind for smart "row" (side-by-side) combo placement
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

            // Compute target position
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

            // Deselect old layers
            for (var s = 1; s <= comp.numLayers; s++) {
                comp.layer(s).selected = false;
            }

            // Add Light layer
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

            // Add Dark layer (parented & pixel-aligned right above Light)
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

            // Resolve unique main layers from selection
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

            // Re-select main layers so user can immediately hit Extend Hold!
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

                // Read all keyframes
                var keys = [];
                for (var k = 1; k <= scProp.numKeys; k++) {
                    keys.push({
                        idx: k,
                        t: scProp.keyTime(k),
                        v: scProp.keyValue(k)
                    });
                }

                // Identify press clusters:
                //   3-key tap:  high -> low -> high
                //   4-key hold: high -> low -> low -> high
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
                            clusters.push({
                                kStart: kA,
                                kDown: kB,
                                kHold: kC,
                                kEnd: keys[p + 3],
                                is4: true
                            });
                            p += 4;
                            continue;
                        }
                        var isTap3 = Math.abs(kC.v[0]) > Math.abs(kB.v[0]) * 1.05;
                        if (isTap3) {
                            clusters.push({
                                kStart: kA,
                                kDown: kB,
                                kHold: null,
                                kEnd: kC,
                                is4: false
                            });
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

                // Pick the latest cluster that starts before tTarget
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

                // Remove old kEnd (and old kHold if 4-key) from highest index first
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
                    var iDown = scProp.nearestKeyIndex(chosen.kDown.t);
                    var iHold = scProp.nearestKeyIndex(tTarget);
                    var iEnd = scProp.nearestKeyIndex(newEndTime);
                    setEasyEase(scProp, iDown, 33.33);
                    setEasyEase(scProp, iHold, 33.33);
                    setEasyEase(scProp, iEnd, 33.33);
                } else {
                    // Collapsed back to a 3-key tap
                    newEndTime = chosen.kDown.t + releaseDur;
                    scProp.setValueAtTime(newEndTime, baseVal);
                    setEasyEase(scProp, scProp.nearestKeyIndex(newEndTime), 33.33);
                }

                // Extend base layer outPoint if needed
                if (lay.outPoint < newEndTime) {
                    ensureCompDuration(lay.source, Math.max(comp.duration + 10, newEndTime + 5));
                    lay.outPoint = Math.max(comp.duration, newEndTime + 0.5);
                }

                // Find matching Dark / Pressed child layer whose inPoint aligns with kStart.t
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
                    ensureCompDuration(bestDark.source, Math.max(comp.duration + 10, tTarget + 10));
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
            ensureMouseTemplates();
            var t = comp.time;
            var f = 1.0 / 60.0;
            var scaleVal = (typeof mouseScale === "number" && mouseScale > 5) ? mouseScale : 45;
            var center = [comp.width / 2, comp.height / 2];

            // Deselect existing layers
            for (var s = 1; s <= comp.numLayers; s++) comp.layer(s).selected = false;

            var mouseLay = null;

            if (presetType === "left") {
                var mCompL = findCompAnywhere("Right Click | Mouse");
                if (!mCompL) throw new Error("Comp 'Right Click | Mouse' not found.");
                ensureCompDuration(mCompL, Math.max(comp.duration + 10, 600));
                mouseLay = comp.layers.add(mCompL);
                mouseLay.name = "Left Click - Mouse";
                mouseLay.collapseTransformation = true;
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
                var mCompR = findCompAnywhere("Right Click | Mouse");
                if (!mCompR) throw new Error("Comp 'Right Click | Mouse' not found.");
                ensureCompDuration(mCompR, Math.max(comp.duration + 10, 600));
                mouseLay = comp.layers.add(mCompR);
                mouseLay.name = "Right Click - Mouse";
                mouseLay.collapseTransformation = true;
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
                var mCompW = findCompAnywhere("Wheel Click | Mouse");
                if (!mCompW) throw new Error("Comp 'Wheel Click | Mouse' not found.");
                ensureCompDuration(mCompW, Math.max(comp.duration + 10, 600));
                mouseLay = comp.layers.add(mCompW);
                mouseLay.name = "Wheel Click - Mouse";
                mouseLay.collapseTransformation = true;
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
                var mCompS = findCompAnywhere("Scroll | Mouse");
                if (!mCompS) throw new Error("Comp 'Scroll | Mouse' not found.");
                ensureCompDuration(mCompS, Math.max(comp.duration + 10, 600));
                mouseLay = comp.layers.add(mCompS);
                mouseLay.name = "Scroll - Mouse";
                mouseLay.collapseTransformation = true;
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

    return {
        setExtensionPath: setExtensionPath,
        insertKeybind: insertKeybind,
        triggerPressSelected: triggerPressSelected,
        extendHoldSelected: extendHoldSelected,
        clearPressAnimation: clearPressAnimation,
        importMousePreset: importMousePreset,
        getContextStatus: getContextStatus
    };
})();
