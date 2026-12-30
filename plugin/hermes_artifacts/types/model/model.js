/* hermes-artifacts Model runtime: a 3D viewer and editor for model.json.
 *
 * Content (the artifact's files):
 *   model.json            the model (params, materials, parts, dims, views); see GUIDE.md
 *   meshes/<name>.<ext>   meshes brought in from files, as data URLs (files.js reads them, elements.js their named pieces)
 *
 * build.js (window.modelKit) turns the model into a THREE scene; this page shows it and lets a person and Hermes edit it: the
 * top row, the tools at the foot, the docked card (panel.js, with the tree of tree.js on top), sections.js, measure.js (its
 * geometry: measuring.js), the gizmo, menus, undo, saving with a preview picture, exports. picking.js finds what is under the
 * pointer, drawing.js and quality.js keep a moving picture fast, view-state.js holds what is on screen as data, quantities.js
 * the amounts. three.js comes through hermes.vendor("three.bundle.js") before the first render; a thumbnail never makes a
 * WebGL context, and without WebGL the card, the tree and the amounts still work.
 */
(function () {
  "use strict";
  window.__hermesDefer = true; // the host's "ready" comes from kit.ready(), after the first real render
  // ------------------------------------------------------------------ strings
  // The UI's words in the app's language (hu over en, key by key); messages to Hermes are always English.
  function pickLang(t, l) { var o = {}, k; for (k in t.en) o[k] = t.en[k]; for (k in t[l] || {}) o[k] = t[l][k]; return o; }
  var kit = window.kit, h = kit.h, C = kit.content, MK = window.modelKit, FILES = window.modelFiles;
  var L = /^hu\b/i.test(C.lang || navigator.language || "") ? "hu" : "en";
  var T = pickLang({
    en: { noHost: "Not connected to Hermes: changes won't be saved.", loading: "Loading the 3D view\u2026", noLib: "The 3D library didn't load. Open the model in Hermes Desktop to see it in 3D.",
      noGL: "This device can't draw 3D here (WebGL is unavailable). The parts, their properties, the parameters and the takeoff still work.",
      noKit: "The model builder didn't load.", bad: "model.json is missing or not valid JSON.", empty: "This model has no parts yet.",
      params: "Parameters", noParams: "This model has no parameters.",
      noSel: "Select a part to see its properties.", nSel: "parts selected",
      top: "Top", front: "Front", right: "Right", iso: "Iso", named: "Saved views",
      persp: "Perspective", ortho: "Orthographic", fit: "Zoom to fit", fitSel: "Zoom to selection",
      select: "Select", move: "Move", rotate: "Rotate", scale: "Scale",
      snap: "Snap", tools: "Tools", snapOff: "No snapping", snapMove: "Move step", snapRot: "Rotate step",
      add: "Add a part", importBtn: "Bring in a mesh file", dropHere: "Drop a mesh file (glb, gltf, fbx, dae, obj, stl, ply, 3mf) or an IFC",
      tooBig: "Mesh files up to 12 MB", badExt: "glb, gltf, fbx, dae, obj, stl, ply, 3mf or ifc", imported: "Added",
      section: "Section", flip: "Flip", axis: "Axis", measure: "Measure", 
      measureHint2: "Click the second point.", dims: "Dimensions", undo: "Undo", redo: "Redo",
      measureHint3: "Click the third point.", angleHint: "Click three points; the angle is at the second.", distance: "Distance",
      
      display: "Display", shaded: "Shaded", wire: "Wireframe", xray: "X-ray",
      isolate: "Isolate selection", unisolate: "Show everything", explode: "Explode", explodeOne: "There is only one piece: nothing to move apart",
      shadow: "Ground shadow", shadowBig: "Ground shadow (off for big models)", anim: "Animation", play: "Play", pause: "Pause",
      save: "Save", saving: "Saving\u2026", saved: "Saved", notSaved: "Not saved",
      conflict: "Changed meanwhile: the new version loads", readOnly: "Earlier version: read-only",
      exp: "Export", expGlb: "GLB (glTF binary)", expStl: "STL", expObj: "OBJ", expPly: "PLY", expPng: "Picture of the view (PNG)",
      expCsv: "Quantity takeoff (CSV)", building: "Building\u2026", noView: "Exports need the 3D view",
      more: "More", close: "Close",
      dup: "Duplicate", del: "Delete", hide: "Hide", show: "Show", comment: "Comment",
      ask: "Ask Hermes", focusPart: "Focus",
      name: "Name", id: "Id", kind: "Kind", at: "Position", rot: "Rotation", scl: "Scale", mat: "Material", tag: "Layer",
      hidden: "Hidden", edges: "Edges", array: "Array", mirror: "Mirror", none: "None", general: "General", geometry: "Geometry",
      roughSize: "Curved shape, measured on its flat facets: size, area and volume are approximate.",
      placement: "Placement", size: "Size", r: "Radius", r2: "Top radius", h: "Height", tube: "Tube radius", n: "Sides",
      depth: "Depth", bevel: "Bevel", angle: "Angle", profile: "Profile", holes: "Holes", path: "Path", closed: "Closed",
      smooth: "Smooth", sections: "Sections", points: "Points", faces: "Faces", src: "File", fitBox: "Fit into", unit: "Unit",
      of: "Instance of", parts: "Parts", fillet: "Fillet",
      arrLinear: "Linear", arrGrid: "Grid", arrRadial: "Radial", count: "Count", spacing: "Spacing", center: "Centre",
      json: "Edit as JSON", apply: "Apply", badJson: "Not valid JSON", draftOld: "This part has changed since you began this text. Apply puts your text in its place, and that change is lost.", draftDrop: "Discard my text",
      draftLong: "This text is too long to be kept when the page closes or Hermes changes the model. Apply it to keep it.",
      color: "Colour", metal: "Metalness", rough: "Roughness", opacity: "Opacity", custom: "Custom colour", presets: "Presets",
      modelMats: "This model's materials", defMat: "Default",
      sharedMat: function (n, k) { return "Changes the material \u201c" + n + "\u201d on " + k + (k === 1 ? " part" : " parts"); },
      layers: "Layers", problems: "Problems", noProblems: "No problems.", exprBad: "Not a number or expression: ",
      copy: "copy", items: "items",
      find: "Search parts and elements", found: function (n) { return n + (n === 1 ? " match" : " matches"); },
      element: "Element", triangles: "Triangles", properties: "Properties", noProps: "The file gives this element no properties.",
      hiddenLeft: function (n) { return "Left out because hidden: " + n + (n === 1 ? " part" : " parts"); },
      outside: "Not in the file, so not shown: ", totalTooBig: "The model's files would be over 15 MB together",
      refused: { native: function (name) { return name + " files can't be read here. Export it as GLB, FBX, OBJ, DAE or STL (GLB keeps names, colours and properties best)."; },
        outsideBuffer: "This .gltf keeps its shapes in another file. Export it as a single .glb.", draco: "Draco-compressed glTF can't be read. Export it without Draco compression.",
        tooComplex: "This file is too detailed to be shown here. Export it with fewer triangles or elements.", xml: "This file's XML declares a document type, which is not read here.",
        broken: "This file is damaged or not what its name says.", cutShort: "This file says it holds more than it does: it is damaged or cut short. Export it again.", noTriangles: "This file has no surfaces to show.", stopped: "Import stopped",
        ifcTooBig: function (e) { return "This IFC is too big to be shown here" + (e.megabytes ? " (" + e.megabytes + " MB)" : "") + ". Export one storey, or fewer element classes."; },
        ifcTooMany: function (e) { return "This IFC has too many elements to be shown here" + (e.count ? " (" + e.count + "; at most 20,000)" : " (at most 20,000)") + ". Export one storey, or fewer element classes."; },
        ifcTooSlow: "This IFC takes too long to read here. Export one storey, or fewer element classes.",
        noReader: "The IFC was not brought in: its reader was not downloaded. Drop the file again to be asked again.",
        notLoaded: "This IFC part is not shown: its reader was not downloaded. Open the model again and choose Download." },
      ifcReader: { ask: "IFC files need the web-ifc reader: 3.7 MB, downloaded once from npm (registry.npmjs.org) to the machine Hermes runs on.", loading: "Downloading the IFC reader\u2026",
        offline: "The machine Hermes runs on could not download it from registry.npmjs.org. Check its internet connection.", refused: "npm (registry.npmjs.org) refused the download. Try again later.",
        wrong: "What arrived is not the expected file, so it was not kept.", disk: "The machine Hermes runs on could not save the IFC reader.", noAnswer: "No answer from Hermes. Check the connection to it.",
        download: "Download", retry: "Try again" },
      ifcSteps: { open: "Reading the IFC\u2026", shapes: "Making the shapes\u2026", data: "Reading the properties\u2026", write: "Finishing\u2026" }, cancel: "Cancel",
      cId: "Id", cName: "Name", cKind: "Kind", cMat: "Material", cTag: "Layer", cCount: "Count", cX: "Size X (mm)", cY: "Size Y (mm)",
      cZ: "Size Z (mm)", cVol: "Volume (m\u00b3)", cArea: "Area (m\u00b2)", cTVol: "Total volume (m\u00b3)", cTArea: "Total area (m\u00b2)", cHidden: "Hidden", cApprox: "Approximate", yes: "yes", sizeOne: "Size of one",
      kinds: { box: "Box", cyl: "Cylinder", cone: "Cone", sphere: "Sphere", torus: "Torus", prism: "Prism", extrude: "Extrusion",
        lathe: "Lathe", sweep: "Sweep", loft: "Loft", hull: "Hull", mesh: "Mesh", file: "Mesh file", group: "Group", ref: "Instance" },
      addKinds: { box: "Box", cyl: "Cylinder", sphere: "Sphere", cone: "Cone", prism: "Prism", extrude: "Extrusion (rounded rectangle)",
        lathe: "Lathe (turned body)" },
      views: "Views", view: "View", back: "Back", left: "Left", bottom: "Bottom", saveView: "Save this view", viewN: function (n) { return "View " + n; }, noViews: "No saved views yet.", openView: "Open",
      updateView: "Update to what is shown", rename: "Rename", moveUp: "Move up", moveDown: "Move down", openFirst: "Open with this view", opensFirst: "opens first", removeView: "Delete view", viewGone: "View deleted",
      quality: "Quality", qAuto: "Automatic", qHigh: "High", qFast: "Fast", moveOptions: "Move, rotate, scale and snapping", props: "Properties",
      addCut: "Add a section", cutAxis: function (axis) { return "Plane across " + axis; }, cutOnFace: "Plane on a face\u2026", cutHere: "Section at this face", cutFace: "Face", cutBox: "Box", cutFaceHint: "Click a face", cutsClear: "Remove all sections", cutsGone: "Sections removed", removeCut: "Remove",
      measureHint: "Click two points", area: "Area", areaHint: "Click a flat face or a cut", noArea: "This face has no closed outline to measure.", areaTooLong: "This outline has too many corners to keep as a dimension.",
      keepDim: "Keep as a dimension", removeDim: "Delete", editDim: "Text and offset\u2026", dimGone: "Dimension deleted", dimText: "Text", dimOffset: "Offset", dimLost: "Its part is gone", noDims: "No dimensions. Measure something and keep it.",
      dimsShow: "Show the dimensions", dimsHide: "Hide the dimensions", measurements: "Measurements", clearAll: "Clear the measurements", units: "Units", unitDefault: "mm, long ones in m too", digits: "Decimals",
      ghost: "Make faint", ghostOthers: "Make the others faint", showAll: "Show everything", selectAll: "Select all", selectAllOf: "Select everything in it", selectLayer: "Select the same layer", selectKind: "Select the same kind",
      copyPart: "Copy", paste: "Paste", mats: "Materials", moreRows: function (n) { return "Show " + n + " more"; }, fold: "Fold", unfold: "Unfold", idTaken: function (id) { return "The id " + id + " is taken."; }, selSize: "Selection", nudge: "Move by the snap step" },
    hu: { noHost: "Nincs kapcsolat a Hermesszel: a m\u00f3dos\u00edt\u00e1sok nem ment\u0151dnek.", loading: "A 3D n\u00e9zet bet\u00f6lt\u00e9se\u2026", noLib: "A 3D k\u00f6nyvt\u00e1r nem t\u00f6lt\u0151d\u00f6tt be. Nyisd meg a modellt a Hermes Desktopban a 3D n\u00e9zethez.",
      noGL: "Ez az eszk\u00f6z itt nem tud 3D-t rajzolni (nincs WebGL). Az elemek, a tulajdons\u00e1gaik, a param\u00e9terek \u00e9s a mennyis\u00e9gi kimutat\u00e1s \u00edgy is m\u0171k\u00f6dnek.",
      noKit: "A modell\u00e9p\u00edt\u0151 nem t\u00f6lt\u0151d\u00f6tt be.", bad: "A model.json hi\u00e1nyzik, vagy nem \u00e9rv\u00e9nyes JSON.", empty: "Ebben a modellben m\u00e9g nincs elem.",
      params: "Param\u00e9terek", noParams: "Ennek a modellnek nincsenek param\u00e9terei.",
      noSel: "Jel\u00f6lj ki egy elemet a tulajdons\u00e1gaihoz.", nSel: "elem kijel\u00f6lve",
      top: "Fel\u00fcln\u00e9zet", front: "El\u00f6ln\u00e9zet", right: "Jobb oldal", iso: "Izometrikus", named: "Mentett n\u00e9zetek",
      persp: "Perspektivikus", ortho: "Ortogon\u00e1lis", fit: "Mindent mutat", fitSel: "Kijel\u00f6l\u00e9sre nagy\u00edt",
      select: "Kijel\u00f6l\u00e9s", move: "Mozgat\u00e1s", rotate: "Elforgat\u00e1s", scale: "M\u00e9retez\u00e9s",
      snap: "Illeszt\u00e9s", tools: "Eszk\u00f6z\u00f6k", snapOff: "Nincs illeszt\u00e9s", snapMove: "Mozgat\u00e1si l\u00e9p\u00e9s", snapRot: "Forgat\u00e1si l\u00e9p\u00e9s",
      add: "Elem hozz\u00e1ad\u00e1sa", importBtn: "H\u00e1l\u00f3f\u00e1jl behoz\u00e1sa", dropHere: "Ejts ide egy h\u00e1l\u00f3f\u00e1jlt (glb, gltf, fbx, dae, obj, stl, ply, 3mf) vagy egy IFC-t",
      tooBig: "Legfeljebb 12 MB-os h\u00e1l\u00f3f\u00e1jl", badExt: "glb, gltf, fbx, dae, obj, stl, ply, 3mf vagy ifc", imported: "Hozz\u00e1adva",
      section: "Metszet", flip: "Megford\u00edt\u00e1s", axis: "Tengely", measure: "M\u00e9r\u00e9s", 
      measureHint2: "Kattints a m\u00e1sodik pontra.", dims: "M\u00e9retvonalak", undo: "Visszavon\u00e1s", redo: "M\u00e9gis",
      measureHint3: "Kattints a harmadik pontra.", angleHint: "Kattints h\u00e1rom pontra; a sz\u00f6g a m\u00e1sodikn\u00e1l van.", distance: "T\u00e1vols\u00e1g",
      
      display: "Megjelen\u00edt\u00e9s", shaded: "\u00c1rnyalt", wire: "Dr\u00f3tv\u00e1z", xray: "R\u00f6ntgen",
      isolate: "Kijel\u00f6l\u00e9s elk\u00fcl\u00f6n\u00edt\u00e9se", unisolate: "Minden megjelen\u00edt\u00e9se", explode: "Robbantott n\u00e9zet", explodeOne: "Csak egy darab van: nincs mit sz\u00e9th\u00fazni",
      shadow: "\u00c1rny\u00e9k a talajon", shadowBig: "\u00c1rny\u00e9k a talajon (nagy modelln\u00e9l ki)", anim: "Anim\u00e1ci\u00f3", play: "Lej\u00e1tsz\u00e1s", pause: "Sz\u00fcnet",
      save: "Ment\u00e9s", saving: "Ment\u00e9s\u2026", saved: "Elmentve", notSaved: "Nem siker\u00fclt menteni",
      conflict: "K\u00f6zben megv\u00e1ltozott: bet\u00f6lt\u00f6m az \u00faj verzi\u00f3t", readOnly: "Kor\u00e1bbi verzi\u00f3: csak olvashat\u00f3",
      exp: "Export\u00e1l\u00e1s", expGlb: "GLB (glTF bin\u00e1ris)", expStl: "STL", expObj: "OBJ", expPly: "PLY", expPng: "A n\u00e9zet k\u00e9pe (PNG)",
      expCsv: "Mennyis\u00e9gkimutat\u00e1s (CSV)", building: "K\u00e9sz\u00fcl\u2026", noView: "Az exporthoz kell a 3D n\u00e9zet",
      more: "Tov\u00e1bbiak", close: "Bez\u00e1r\u00e1s",
      dup: "Duplik\u00e1l\u00e1s", del: "T\u00f6rl\u00e9s", hide: "Elrejt\u00e9s", show: "Megjelen\u00edt\u00e9s", comment: "Megjegyz\u00e9s",
      ask: "K\u00e9rdezd a Hermest", focusPart: "R\u00e1k\u00f6zel\u00edt\u00e9s",
      name: "N\u00e9v", id: "Azonos\u00edt\u00f3", kind: "T\u00edpus", at: "Hely", rot: "Elforgat\u00e1s", scl: "M\u00e9retar\u00e1ny", mat: "Anyag", tag: "R\u00e9teg",
      hidden: "Rejtett", edges: "\u00c9lek", array: "Kioszt\u00e1s", mirror: "T\u00fckr\u00f6z\u00e9s", none: "Nincs", general: "\u00c1ltal\u00e1nos", geometry: "Geometria",
      roughSize: "\u00cdvelt alak, a s\u00edk lapjain m\u00e9rve: a m\u00e9ret, a fel\u00fclet \u00e9s a t\u00e9rfogat k\u00f6zel\u00edt\u0151.",
      placement: "Elhelyez\u00e9s", size: "M\u00e9ret", r: "Sug\u00e1r", r2: "Fels\u0151 sug\u00e1r", h: "Magass\u00e1g", tube: "Cs\u0151sug\u00e1r", n: "Oldalak",
      depth: "Vastags\u00e1g", bevel: "\u00c9llet\u00f6r\u00e9s", angle: "Sz\u00f6g", profile: "Profil", holes: "Lyukak", path: "\u00datvonal", closed: "Z\u00e1rt",
      smooth: "Sima", sections: "Szelv\u00e9nyek", points: "Pontok", faces: "Lapok", src: "F\u00e1jl", fitBox: "Befoglal\u00f3 m\u00e9ret", unit: "M\u00e9rt\u00e9kegys\u00e9g",
      of: "P\u00e9ld\u00e1ny ebb\u0151l", parts: "Elemek", fillet: "Lekerek\u00edt\u00e9s",
      arrLinear: "Line\u00e1ris", arrGrid: "R\u00e1cs", arrRadial: "K\u00f6rk\u00f6r\u00f6s", count: "Darab", spacing: "Oszt\u00e1s", center: "K\u00f6z\u00e9ppont",
      json: "Szerkeszt\u00e9s JSON-k\u00e9nt", apply: "Alkalmaz", badJson: "Nem \u00e9rv\u00e9nyes JSON", draftOld: "Ez a r\u00e9sz megv\u00e1ltozott, mi\u00f3ta elkezdted ezt a sz\u00f6veget. Az Alkalmaz a te sz\u00f6vegedet teszi a hely\u00e9re, \u00e9s az a v\u00e1ltoz\u00e1s elv\u00e9sz.", draftDrop: "Saj\u00e1t sz\u00f6veg elvet\u00e9se",
      draftLong: "Ez a sz\u00f6veg t\u00fal hossz\u00fa ahhoz, hogy megmaradjon, amikor az oldal bez\u00e1rul vagy a Hermes m\u00f3dos\u00edtja a modellt. Alkalmazd, hogy megmaradjon.",
      color: "Sz\u00edn", metal: "F\u00e9mess\u00e9g", rough: "\u00c9rdess\u00e9g", opacity: "\u00c1tl\u00e1tszatlans\u00e1g", custom: "Egyedi sz\u00edn", presets: "El\u0151re megadott",
      modelMats: "A modell anyagai", defMat: "Alap\u00e9rtelmezett",
      sharedMat: function (n, k) { return "A(z) \u201e" + n + "\u201d anyagot m\u00f3dos\u00edtja " + k + " elemen"; },
      layers: "R\u00e9tegek", problems: "Hib\u00e1k", noProblems: "Nincs hiba.", exprBad: "Nem sz\u00e1m vagy kifejez\u00e9s: ",
      copy: "m\u00e1solat", items: "db",
      find: "Elemek keres\u00e9se", found: function (n) { return n + " tal\u00e1lat"; },
      element: "F\u00e1jlelem", triangles: "H\u00e1romsz\u00f6gek", properties: "Tulajdons\u00e1gok", noProps: "A f\u00e1jl nem ad tulajdons\u00e1got ehhez az elemhez.",
      hiddenLeft: function (n) { return "Rejtett, ez\u00e9rt kimaradt: " + n + " elem"; },
      outside: "Nincs a f\u00e1jlban, ez\u00e9rt nem l\u00e1tszik: ", totalTooBig: "A modell f\u00e1jljai egy\u00fctt 15 MB f\u00f6l\u00f6tt lenn\u00e9nek",
      refused: { native: function (name) { return name + "-f\u00e1jl itt nem olvashat\u00f3. Export\u00e1ld GLB, FBX, OBJ, DAE vagy STL form\u00e1tumba (a GLB \u0151rzi meg legjobban a neveket, sz\u00edneket \u00e9s tulajdons\u00e1gokat)."; },
        outsideBuffer: "Ennek a .gltf f\u00e1jlnak a form\u00e1i egy m\u00e1sik f\u00e1jlban vannak. Export\u00e1ld egyetlen .glb f\u00e1jlba.", draco: "A Draco-t\u00f6m\u00f6r\u00edtett glTF nem olvashat\u00f3. Export\u00e1ld Draco-t\u00f6m\u00f6r\u00edt\u00e9s n\u00e9lk\u00fcl.",
        tooComplex: "Ez a f\u00e1jl t\u00fal r\u00e9szletes ahhoz, hogy itt megjelenjen. Export\u00e1ld kevesebb h\u00e1romsz\u00f6ggel vagy elemmel.", xml: "A f\u00e1jl XML-je dokumentumt\u00edpust ad meg, ezt itt nem olvassuk be.",
        broken: "Ez a f\u00e1jl s\u00e9r\u00fclt, vagy nem az, aminek a neve mondja.", cutShort: "Ez a f\u00e1jl t\u00f6bbet mond, mint amennyi benne van: s\u00e9r\u00fclt vagy csonka. Export\u00e1ld \u00fajra.", noTriangles: "Ebben a f\u00e1jlban nincs megjelen\u00edthet\u0151 fel\u00fclet.", stopped: "A behoz\u00e1s le\u00e1llt",
        ifcTooBig: function (e) { return "Ez az IFC t\u00fal nagy ahhoz, hogy itt megjelenjen" + (e.megabytes ? " (" + e.megabytes + " MB)" : "") + ". Export\u00e1lj egyetlen szintet, vagy kevesebb elemoszt\u00e1lyt."; },
        ifcTooMany: function (e) { return "Ebben az IFC-ben t\u00fal sok elem van ahhoz, hogy itt megjelenjen" + (e.count ? " (" + e.count + "; legfeljebb 20 000)" : " (legfeljebb 20 000)") + ". Export\u00e1lj egyetlen szintet, vagy kevesebb elemoszt\u00e1lyt."; },
        ifcTooSlow: "Ennek az IFC-nek a beolvas\u00e1sa itt t\u00fal sok\u00e1ig tart. Export\u00e1lj egyetlen szintet, vagy kevesebb elemoszt\u00e1lyt.",
        noReader: "Az IFC nem ker\u00fclt be: az olvas\u00f3ja nincs let\u00f6ltve. H\u00fazd be \u00fajra a f\u00e1jlt, \u00e9s \u00fajra megk\u00e9rdezz\u00fck.",
        notLoaded: "Ez az IFC-elem nem l\u00e1tszik: az olvas\u00f3ja nincs let\u00f6ltve. Nyisd meg \u00fajra a modellt, \u00e9s v\u00e1laszd a Let\u00f6lt\u00e9st." },
      ifcReader: { ask: "Az IFC-f\u00e1jlokhoz a web-ifc olvas\u00f3 kell: 3,7 MB, egyszer t\u00f6lt\u0151dik le az npm-r\u0151l (registry.npmjs.org) arra a g\u00e9pre, amelyen a Hermes fut.", loading: "Az IFC-olvas\u00f3 let\u00f6lt\u00e9se\u2026",
        offline: "Az a g\u00e9p, amelyen a Hermes fut, nem tudta let\u00f6lteni a registry.npmjs.org c\u00edmr\u0151l. Ellen\u0151rizd az internetkapcsolat\u00e1t.", refused: "Az npm (registry.npmjs.org) elutas\u00edtotta a let\u00f6lt\u00e9st. Pr\u00f3b\u00e1ld \u00fajra k\u00e9s\u0151bb.",
        wrong: "Nem a v\u00e1rt f\u00e1jl \u00e9rkezett, ez\u00e9rt nem maradt meg.", disk: "Az a g\u00e9p, amelyen a Hermes fut, nem tudta elmenteni az IFC-olvas\u00f3t.", noAnswer: "A Hermes nem v\u00e1laszolt. Ellen\u0151rizd a kapcsolatot.",
        download: "Let\u00f6lt\u00e9s", retry: "\u00dajra" },
      ifcSteps: { open: "Az IFC beolvas\u00e1sa\u2026", shapes: "A form\u00e1k elk\u00e9sz\u00edt\u00e9se\u2026", data: "A tulajdons\u00e1gok beolvas\u00e1sa\u2026", write: "Befejez\u00e9s\u2026" }, cancel: "M\u00e9gse",
      cId: "Azonos\u00edt\u00f3", cName: "N\u00e9v", cKind: "T\u00edpus", cMat: "Anyag", cTag: "R\u00e9teg", cCount: "Darab", cX: "M\u00e9ret X (mm)", cY: "M\u00e9ret Y (mm)",
      cZ: "M\u00e9ret Z (mm)", cVol: "T\u00e9rfogat (m\u00b3)", cArea: "Fel\u00fclet (m\u00b2)", cTVol: "\u00d6sszt\u00e9rfogat (m\u00b3)", cTArea: "\u00d6sszfel\u00fclet (m\u00b2)", cHidden: "Rejtett", cApprox: "K\u00f6zel\u00edt\u0151", yes: "igen", sizeOne: "Egy darab m\u00e9rete",
      views: "N\u00e9zetek", view: "N\u00e9zet", back: "H\u00e1tuln\u00e9zet", left: "Bal oldal", bottom: "Aluln\u00e9zet", saveView: "N\u00e9zet ment\u00e9se", viewN: function (n) { return n + ". n\u00e9zet"; }, noViews: "M\u00e9g nincs mentett n\u00e9zet.", openView: "Megnyit\u00e1s",
      updateView: "Friss\u00edt\u00e9s a l\u00e1that\u00f3ra", rename: "\u00c1tnevez\u00e9s", moveUp: "Mozgat\u00e1s fel", moveDown: "Mozgat\u00e1s le", openFirst: "Ezzel a n\u00e9zettel ny\u00edljon meg", opensFirst: "ez ny\u00edlik meg", removeView: "N\u00e9zet t\u00f6rl\u00e9se", viewGone: "N\u00e9zet t\u00f6r\u00f6lve",
      quality: "Min\u0151s\u00e9g", qAuto: "Automatikus", qHigh: "Magas", qFast: "Gyors", moveOptions: "Mozgat\u00e1s, forgat\u00e1s, m\u00e9retez\u00e9s \u00e9s illeszt\u00e9s", props: "Tulajdons\u00e1gok",
      addCut: "Metszet hozz\u00e1ad\u00e1sa", cutAxis: function (axis) { return "S\u00edk " + axis + " ir\u00e1nyban"; }, cutOnFace: "S\u00edk egy lapra\u2026", cutHere: "Metszet ezen a lapon", cutFace: "Lap", cutBox: "Doboz", cutFaceHint: "Kattints egy lapra", cutsClear: "Minden metszet t\u00f6rl\u00e9se", cutsGone: "Metszetek t\u00f6r\u00f6lve", removeCut: "Elt\u00e1vol\u00edt\u00e1s",
      measureHint: "Kattints k\u00e9t pontra", area: "Ter\u00fclet", areaHint: "Kattints egy s\u00edk lapra vagy metszetre", noArea: "Ennek a lapnak nincs z\u00e1rt k\u00f6rvonala, ez\u00e9rt nem m\u00e9rhet\u0151.", areaTooLong: "Ennek a k\u00f6rvonalnak t\u00fal sok sarka van ahhoz, hogy m\u00e9retk\u00e9nt megmaradjon.",
      keepDim: "Megtart\u00e1s m\u00e9retk\u00e9nt", removeDim: "T\u00f6rl\u00e9s", editDim: "Sz\u00f6veg \u00e9s t\u00e1vols\u00e1g\u2026", dimGone: "M\u00e9ret t\u00f6r\u00f6lve", dimText: "Sz\u00f6veg", dimOffset: "T\u00e1vols\u00e1g", dimLost: "Az eleme m\u00e1r nincs meg", noDims: "Nincs m\u00e9ret. M\u00e9rj le valamit, \u00e9s tartsd meg.",
      dimsShow: "M\u00e9retek megjelen\u00edt\u00e9se", dimsHide: "M\u00e9retek elrejt\u00e9se", measurements: "M\u00e9r\u00e9sek", clearAll: "M\u00e9r\u00e9sek t\u00f6rl\u00e9se", units: "M\u00e9rt\u00e9kegys\u00e9gek", unitDefault: "mm, a hossz\u00faak m-ben is", digits: "Tizedesek",
      ghost: "Halv\u00e1ny\u00edt\u00e1s", ghostOthers: "A t\u00f6bbi halv\u00e1ny\u00edt\u00e1sa", showAll: "Minden megjelen\u00edt\u00e9se", selectAll: "Mind kijel\u00f6l\u00e9se", selectAllOf: "Minden kijel\u00f6l\u00e9se benne", selectLayer: "Azonos r\u00e9teg kijel\u00f6l\u00e9se", selectKind: "Azonos t\u00edpus kijel\u00f6l\u00e9se",
      copyPart: "M\u00e1sol\u00e1s", paste: "Beilleszt\u00e9s", mats: "Anyagok", moreRows: function (n) { return "M\u00e9g " + n + " mutat\u00e1sa"; }, fold: "\u00d6sszecsuk\u00e1s", unfold: "Kinyit\u00e1s", idTaken: function (id) { return "A(z) " + id + " azonos\u00edt\u00f3 m\u00e1r foglalt."; }, selSize: "Kijel\u00f6l\u00e9s", nudge: "Mozgat\u00e1s az illeszt\u00e9si l\u00e9p\u00e9ssel",
      kinds: { box: "Has\u00e1b", cyl: "Henger", cone: "K\u00fap", sphere: "G\u00f6mb", torus: "T\u00f3rusz", prism: "Prizma", extrude: "Kih\u00faz\u00e1s",
        lathe: "Forg\u00e1stest", sweep: "S\u00f6pr\u00e9s", loft: "\u00c1tmenet", hull: "Burok", mesh: "H\u00e1l\u00f3", file: "H\u00e1l\u00f3f\u00e1jl", group: "Csoport", ref: "P\u00e9ld\u00e1ny" },
      addKinds: { box: "Has\u00e1b", cyl: "Henger", sphere: "G\u00f6mb", cone: "K\u00fap", prism: "Prizma", extrude: "Kih\u00faz\u00e1s (lekerek\u00edtett t\u00e9glalap)",
        lathe: "Forg\u00e1stest (eszterg\u00e1lt)" } }
  }, L);
  kit.degraded(T.noHost); // no host: said once; the page still shows what it has

  var app = document.getElementById("md-app"), viewEl = document.getElementById("md-view"), panelEl = document.getElementById("md-panel"), barEl = document.getElementById("md-bar");
  var R = Math.round, DEG = Math.PI / 180;
  function clamp(v, a, b) { return Math.max(a, Math.min(b, v)); }
  function isNum(v) { return typeof v === "number" && isFinite(v); }
  function isObj(v) { return !!v && typeof v === "object" && !Array.isArray(v); }
  function clone(v) { return v == null ? v : JSON.parse(JSON.stringify(v)); }
  function round(v, p) { var k = Math.pow(10, p == null ? 3 : p), r = Math.round(v * k) / k; return r === 0 ? 0 : r; }
  function errText(e) { return String(e && e.message || e); }
  var NF = {};
  function fmt(v, d) {
    d = d == null ? 1 : d;
    var f = NF[d] || (NF[d] = new Intl.NumberFormat(L === "hu" ? "hu-HU" : "en-US", { maximumFractionDigits: d }));
    return f.format(Math.abs(v) < Math.pow(10, -d) / 2 ? 0 : v);
  }
  // the model's icons, its menus' too (kit.menu takes a name): md-<name>, the kit's where it has no own
  function icon(n) { return kit.icon("md-" + n); }

  // ------------------------------------------------------------------ thumbnail: the saved picture, never WebGL
  var model = kit.json("model.json", null);
  if (C.thumb) {
    var tb = h("div", { "class": "md-thumb" });
    if (typeof C.preview === "string" && /^data:image\//.test(C.preview)) tb.appendChild(h("img", { src: C.preview, alt: "" }));
    else { tb.insertAdjacentHTML("beforeend", icon("cube")); tb.appendChild(h("div", { text: (isObj(model) && model.title) || C.title || "" })); }
    app.replaceChildren(tb);
    kit.ready();
    return;
  }
  if (!isObj(model)) { app.replaceChildren(h("div", { "class": "kit-empty", text: T.bad })); kit.ready(); return; }

  // ------------------------------------------------------------------ state and the model
  var glOK = false, latest = true, stopped = false;
  function editable() { return latest && !stopped && !!MK && !!THREE; }
  var sel = [], hover = null, panelHidden = false, narrow = false, sheetOpen = false;
  var gizmoMode = "translate", lastMode = "translate", snap = { on: true, move: 10, rot: 15 };
  var live = {}, V = {}, P = { values: {}, defs: [], problems: [] }, probs = [], badParts = {};
  var layerOff = {}, localHidden = {}, collapsed = {}, opened = {}; // collapsed, opened: groups folded, file parts and elements unfolded in the tree
  // view-only looks: display mode, the isolated parts, whether the others show faintly, parts made faint, the explode amount (0 to 1), the ground shadow
  var displayMode = "shaded", isolated = null, ghostOthers = false, ghosted = {}, explode = 0, explodeOpen = false, shadowOn = true;
  var built = null, root = null, bbox = null;

  function parts() { return Array.isArray(model.parts) ? model.parts : []; }
  function walk(list, parent, fn, depth) {
    (Array.isArray(list) ? list : []).forEach(function (p, i) {
      if (!isObj(p)) return;
      fn(p, list, i, parent, depth || 0);
      if (p.kind === "group" && Array.isArray(p.parts)) walk(p.parts, p, fn, (depth || 0) + 1);
    });
  }
  function find(id) {
    var r = null;
    walk(parts(), null, function (p, list, i, parent) { if (!r && p.id === id) r = { part: p, list: list, i: i, parent: parent }; });
    return r;
  }
  /** Every part by its id ({part, list, i, parent}, the first of a duplicated id, as find gives it): for loops over all parts. */
  function partIndex() {
    var index = Object.create(null);
    walk(parts(), null, function (p, list, i, parent) { if (p.id != null && !(p.id in index)) index[p.id] = { part: p, list: list, i: i, parent: parent }; });
    return index;
  }
  function allIds() { var o = {}; walk(parts(), null, function (p) { if (p.id != null) o[p.id] = 1; }); return o; }
  var spoken = Object.create(null); // ids of deleted parts and of parts with a comment: a new part never takes one
  function uid(base) {
    base = String(base || "part").replace(/[^A-Za-z0-9_-]+/g, "-").replace(/^-+|-+$/g, "").replace(/-\d+$/, "").slice(0, 34) || "part";
    var ids = allIds(), n = 1, id = base;
    while (ids[id] || spoken[id]) id = base + "-" + (++n);
    return id;
  }
  function label(p) { return String(p && (p.name || p.id) || ""); }

  // Elements: the named pieces inside a file part (elements.js). Their ids are "<part id>/<key>", in the selection, the
  // isolated and the hidden ones beside the parts' own; find() gives null for them: only a part is moved, copied or deleted.
  var records = new Map(), keyIndexes = new WeakMap(), elementObjects = new WeakMap();
  /** The element of an id: {part (its part's id), index, element}, or null. */
  function elementOf(id) {
    var slash = String(id).indexOf("/"), record = slash > 0 && records.get(id.slice(0, slash));
    if (!record || !record.elements) return null;
    if (!keyIndexes.has(record.elements)) keyIndexes.set(record.elements, new Map(record.elements.map(function (e, i) { return [e.key, i]; })));
    var index = keyIndexes.get(record.elements).get(id.slice(slash + 1));
    return index === undefined ? null : { part: record.id, index: index, element: record.elements[index] };
  }
  /** What an element is: its IFC class, or only an element. */
  function kindOf(element) { return element.props.GlobalId && typeof element.props.Class === "string" ? element.props.Class : T.element; }
  /** The objects that show a part (its own first, then its mirrored copies) or an element (in each of its part's). */
  function objectsOf(id) {
    if (!built) return [];
    if (built.byId[id]) return [built.byId[id]].concat(built.copies[id] || []);
    var e = elementOf(id);
    if (!e) return [];
    return objectsOf(e.part).reduce(function (all, object) {
      if (!elementObjects.has(object)) {
        var byElement = [];
        object.traverse(function (o) { var i = o.userData.element; if (i != null) (byElement[i] = byElement[i] || []).push(o); });
        elementObjects.set(object, byElement);
      }
      return all.concat(elementObjects.get(object)[e.index] || []);
    }, []);
  }
  function exists(id) { return !!find(id) || !!elementOf(id); }
  function nameOf(id) { var f = find(id), e = f ? null : elementOf(id); return f ? label(f.part) : e ? e.element.name : ""; }
  /** The keys of the elements a file part keeps hidden (an instance: its own list, else its source's). */
  function hiddenKeys(part) {
    for (var steps = 0; part && steps < 20; steps++) {
      if (Array.isArray(part.hide)) return part.hide;
      var source = part.kind === "ref" && find(part.of);
      part = source && source.part;
    }
    return [];
  }
  function isHidden(id) {
    if (localHidden[id]) return true;
    var f = find(id), e = f ? null : elementOf(id);
    return f ? !!f.part.hidden : !!e && hiddenKeys(find(e.part).part).indexOf(e.element.key) >= 0;
  }
  /** The selected parts without those whose group is selected too (they move with it). */
  function topSel() {
    return sel.filter(function (id) {
      var f = find(id), up = f && f.parent;
      while (up) { if (sel.indexOf(up.id) >= 0) return false; var g = find(up.id); up = g && g.parent; }
      return !!f;
    });
  }

  // values: the params (with the live slider overrides) and the expressions that use them
  function paramsOf(m, over) {
    if (!MK) return { values: {}, defs: [], problems: [] };
    try { return MK.params(m, over) || { values: {}, defs: [], problems: [] }; } catch (e) { return { values: {}, defs: [], problems: [{ path: "params", msg: errText(e) }] }; }
  }
  function refreshParams() {
    P = paramsOf(model);
    V = P.values || {};
    if (Object.keys(live).length) V = paramsOf(model, live).values || V; // the slider's value flows into the params made of it
  }
  function ev(x, d) {
    if (isNum(x)) return x;
    if (typeof x === "string" && x.trim() && MK) { try { var r = MK.evalExpr(x, V); return isNum(r) ? r : d; } catch (e) { return d; } }
    return d;
  }
  function ev3(a, d) { a = Array.isArray(a) ? a : []; return [ev(a[0], d), ev(a[1], d), ev(a[2], d)]; }
  function scl3(s) { if (Array.isArray(s)) return ev3(s, 1); var k = ev(s, 1); return [k, k, k]; }

  // model.json text: 2-space JSON, short arrays and flat objects on one line, keys in the order they came
  function flat(v) { return v === null || typeof v !== "object"; }
  function oneLine(v) {
    if (flat(v)) return JSON.stringify(v);
    if (Array.isArray(v)) return "[" + v.map(oneLine).join(", ") + "]";
    return "{" + Object.keys(v).filter(function (k) { return v[k] !== undefined; }).map(function (k) { return JSON.stringify(k) + ": " + oneLine(v[k]); }).join(", ") + "}";
  }
  function inlinable(v) {
    var leaf = function (x) { return flat(x) || (Array.isArray(x) && x.every(flat)); };
    if (Array.isArray(v)) return v.every(leaf);
    return Object.keys(v).every(function (k) { return leaf(v[k]); });
  }
  function ser(v, ind) {
    if (flat(v)) return JSON.stringify(isNum(v) || typeof v !== "number" ? v : null);
    if (inlinable(v)) { var one = oneLine(v); if (one.length + ind.length <= 110) return one; }
    var ni = ind + "  ";
    if (Array.isArray(v)) return v.length ? "[\n" + v.map(function (x) { return ni + ser(x, ni); }).join(",\n") + "\n" + ind + "]" : "[]";
    var ks = Object.keys(v).filter(function (k) { return v[k] !== undefined; });
    return ks.length ? "{\n" + ks.map(function (k) { return ni + JSON.stringify(k) + ": " + ser(v[k], ni); }).join(",\n") + "\n" + ind + "}" : "{}";
  }
  function modelText() { return ser(model, "") + "\n"; }

  // ------------------------------------------------------------------ edits: undo/redo, unsaved, rebuild
  var undoStack = [], redoStack = [], savedText = modelText(), pendingMeshes = {}, goneFiles = []; // goneFiles: published .ifc files, now kept as GLB
  function snapshot() { return { m: JSON.stringify(model), sel: sel.slice() }; }
  function checkpoint() { undoStack.push(snapshot()); if (undoStack.length > 100) undoStack.shift(); redoStack.length = 0; }
  function restoreSnap(s) { model = JSON.parse(s.m); var ids = allIds(); sel = s.sel.filter(function (id) { return ids[id.split("/")[0]]; }); changed(); }
  function undo() { if (!editable() || !undoStack.length) return; redoStack.push(snapshot()); restoreSnap(undoStack.pop()); }
  function redo() { if (!editable() || !redoStack.length) return; undoStack.push(snapshot()); restoreSnap(redoStack.pop()); }
  function meshRefs() { var o = {}; walk(parts(), null, function (p) { if (p.kind === "file" && typeof p.src === "string") o[p.src] = 1; }); return o; }
  function pendingRefs() { var r = meshRefs(); return Object.keys(pendingMeshes).filter(function (p) { return r[p]; }); }
  /** After every edit of the model: its save, values, a rebuild, the panel, the view context. */
  function changed() {
    saves.changed();
    refreshParams();
    rebuild();
    if (!building) { renderPanel(); drawChrome(); sendView(); } // else once, when the new build is there (swap)
  }
  /** joins: still in the last undo step (a colour being dragged, a key held). */
  function edit(fn, joins) { if (!editable()) return; if (trying) return fn(); if (!joins) checkpoint(); fn(); changed(); }
  /** An edit of what lies beside the shapes (views, dimensions, units): nothing is built again. */
  function editAside(fn) {
    if (!editable()) return;
    if (trying) return fn(model);
    checkpoint(); fn(model); saves.changed();
    collectProblems(); measure.drawDims(); renderPanel(); drawChrome(); sendView(); invalidate();
  }

  // ------------------------------------------------------------------ the page's chrome (built before the 3D loads)
  /** An icon button; key: its shortcut, shown in its tooltip. */
  function btn(ic, title, fn, cls, key) {
    var b = h("button", { type: "button", "class": "kit-btn" + (cls ? " " + cls : ""), title: key ? title + " (" + key + ")" : title, "aria-label": title, html: ic ? icon(ic) : "" });
    b.addEventListener("click", fn);
    return b;
  }
  /** One that is on or off. */
  function toggle(ic, title, on, fn, cls, key) { var b = btn(ic, title, fn, (on ? "is-on" : "") + (cls ? " " + cls : ""), key); b.setAttribute("aria-pressed", String(!!on)); return b; }
  function sep(cls) { return h("span", { "class": "md-sep" + (cls ? " " + cls : ""), "aria-hidden": "true" }); }
  var msgEl = h("div", { "class": "md-msg", role: "status" }, [h("div", { text: T.loading })]);
  var tipEl = h("div", { "class": "md-tip", hidden: true });
  var dropEl = h("div", { "class": "md-drop", hidden: true, text: T.dropHere });
  var axesEl = document.createElementNS("http://www.w3.org/2000/svg", "svg");
  axesEl.setAttribute("class", "md-axes"); axesEl.setAttribute("viewBox", "-38 -38 76 76"); axesEl.setAttribute("aria-hidden", "true");
  var statusEl = h("span", { "class": "md-status", "aria-live": "polite" });
  var saveBtn = h("button", { type: "button", "class": "kit-btn md-save", title: T.save + " (Ctrl+S)", text: T.save, hidden: true, onclick: function () { save(); } });
  // the top row: the view on the left; saving, export and the card on the right, the comment control last
  var barL = h("div", { "class": "md-bar-l", role: "toolbar", "aria-label": T.view }), barR = h("div", { "class": "md-bar-r", role: "toolbar", "aria-label": T.exp });
  var commentCtl = kit.commentControl();
  barEl.append(barL, h("span", { "class": "md-gap" }), statusEl, saveBtn, barR);
  if (commentCtl) barEl.append(sep(), commentCtl);
  var pillB = h("div", { "class": "dc-pill md-pill md-pill-b", "data-comment-keep": "", role: "toolbar", "aria-label": T.tools });
  var selBar = h("div", { "class": "dc-pill md-pill md-selbar", "data-comment-keep": "", role: "toolbar", "aria-label": T.selSize, hidden: true });
  function dockCard(cls) { return h("div", { "class": "md-card" + (cls ? " " + cls : ""), "data-comment-keep": "", hidden: true }); }
  var secCard = dockCard("is-stack"), measCard = dockCard(), explodeCard = dockCard(), animCard = dockCard();
  viewEl.append(msgEl, pillB, h("div", { "class": "md-dock" }, [measCard, secCard, explodeCard, animCard]), selBar, axesEl, tipEl, dropEl);

  function views() { return (Array.isArray(model.views) ? model.views : []).filter(isObj); }
  var VIEWS = { iso: [1, -1, 0.85], front: [0, -1, 0], right: [1, 0, 0], top: [0, -0.001, 1], back: [0, 1, 0], left: [-1, 0, 0], bottom: [0, -0.001, -1] };
  var VIEW_KEYS = { iso: "0", front: "1", right: "2", top: "3" };
  var nowView = null; // the name of the view the camera stands in, until it is turned
  function isOrtho() { return !!(camera && camera.isOrthographicCamera); }
  function toggleOrtho() { setOrtho(!isOrtho()); drawChrome(); }
  function viewName(v) { return String(v.name || v.id || T.view).slice(0, 60); }
  function standardViews() { return Object.keys(VIEWS).map(function (name) { return { id: "view-" + name, label: T[name], keys: VIEW_KEYS[name], disabled: !glOK, onClick: function () { setView(name); } }; }); }
  function viewMenu() {
    var named = views();
    return standardViews().concat(named.length ? [{ hint: T.named }] : [], named.map(function (v) { return { label: viewName(v), on: nowView === viewName(v), onClick: function () { namedView(v); } }; }),
      [{ sep: true }, { icon: "plus", label: T.saveView, disabled: !editable(), onClick: function () { saveView(T.viewN(views().length + 1)); setTab("views"); } }, { sep: true },
        { icon: "md-persp", label: T.persp, on: !isOrtho(), keys: "P", onClick: function () { setOrtho(false); drawChrome(); } }, { icon: "md-ortho", label: T.ortho, on: isOrtho(), keys: "P", onClick: function () { setOrtho(true); drawChrome(); } },
        { sep: true }, { icon: "md-fitAll", label: T.fit, keys: sel.length ? null : "F", onClick: function () { fitAll(true); } }, { icon: "md-fitSel", label: T.fitSel, keys: "F", disabled: !sel.length, onClick: focusSel }]);
  }
  /** The page's entries in the host's title menu, which are this page's More menu too where there is no host. */
  function viewCommands() {
    return standardViews().slice(0, 4).concat([{ id: "fit", label: T.fit, keys: "F", disabled: !glOK, onClick: function () { fitAll(true); } }, { id: "ortho", label: T.ortho, keys: "P", on: isOrtho(), disabled: !glOK, onClick: toggleOrtho },
      { id: "dims", label: T.dims, keys: "D", on: measure.isShown(), disabled: !glOK, onClick: toggleDims }, { id: "show-all", label: T.showAll, keys: "Shift+H", disabled: !somethingAside(), onClick: showAll }],
      [["auto", T.qAuto], ["high", T.qHigh], ["fast", T.qFast]].map(function (q) { return { id: "quality-" + q[0], label: T.quality + ": " + q[1], on: quality.choice() === q[0], disabled: !glOK, onClick: function () { setQuality(q[0]); } }; }));
  }
  var exportHosted = false, saidCommands = "", commandsTimer = 0;
  function declareCommands() {
    if (!window.hermes || !window.hermes.chrome) return;
    clearTimeout(commandsTimer);
    commandsTimer = setTimeout(function () {
      var list = viewCommands().map(function (c) { return { id: c.id, label: c.label, keys: c.keys, on: !!c.on, disabled: !!c.disabled }; }), text = JSON.stringify(list);
      if (text === saidCommands) return;
      saidCommands = text;
      window.hermes.chrome({ view: list }).catch(function () {});
    }, 300);
  }
  function drawChrome() {
    kit.keepFocus(barEl, function () {
      var viewBtn = btn("cube", T.view, function () { kit.menu(viewBtn, viewMenu()); }, "md-viewbtn");
      viewBtn.insertAdjacentHTML("beforeend", "<span></span>" + kit.icon("caretDown"));
      viewBtn.querySelector("span").textContent = nowView || T.view;
      viewBtn.setAttribute("aria-haspopup", "menu");
      var orthoBtn = btn(isOrtho() ? "ortho" : "persp", isOrtho() ? T.ortho : T.persp, toggleOrtho, "", "P");
      [viewBtn, orthoBtn].forEach(function (b) { b.disabled = !glOK; });
      barL.replaceChildren(viewBtn, orthoBtn);
      var expBtn = exportHosted ? null : btn("download", T.exp, function () { kit.menu(expBtn, exportItems().concat({ sep: true }, viewCommands())); });
      barR.replaceChildren.apply(barR, [expBtn, toggle("sliders", T.props, panelShown(), function () { togglePanel(); }, "md-panelbtn")].filter(Boolean));
    });
    kit.keepFocus(pillB, drawTools);
    drawSelBar(); fitChrome(); declareCommands();
  }
  function caretButton(name, items) { var b = h("button", { type: "button", "class": "kit-btn md-caretonly", title: name, "aria-label": name, "aria-haspopup": "menu", html: kit.icon("caretDown") }); b.addEventListener("click", function () { kit.menu(b, items()); }); return b; }
  var GIZMO = { translate: { name: "move", icon: "md-move", keys: "W" }, rotate: { name: "rotate", icon: "md-rotate", keys: "E" }, scale: { name: "scale", icon: "md-scale", keys: "R" } };
  function drawTools() {
    var ed = editable(), items = [], measuring = measure.isOn(), steps = [];
    if (ed) {
      steps = [btn("undo", T.undo, undo, glOK ? "md-wide-only" : "", "Ctrl+Z"), btn("redo", T.redo, redo, glOK ? "md-wide-only" : "", "Ctrl+Shift+Z")];
      steps[0].disabled = !undoStack.length; steps[1].disabled = !redoStack.length;
    }
    if (glOK) {
      if (ed) {
        var mode = gizmoMode || lastMode, way = GIZMO[mode];
        items.push(toggle("cursor", T.select, !measuring && !gizmoMode, function () { setGizmo(null); }, "", "Q"),
          toggle(way.name, T[way.name], !measuring && !!gizmoMode, function () { setGizmo(mode); }, "", way.keys), caretButton(T.moveOptions, moveItems), sep());
        var addBtn = btn("plus", T.add, function () { kit.menu(addBtn, addItems()); });
        items.push(addBtn, sep());
      }
      items.push(toggle("ruler", T.measure, measuring, function () { setMeasure(!measuring); }, "", "M"), toggle("section", T.section, sections.any(), sections.toggle, "", "X"),
        toggle("target", isolated ? T.unisolate : T.isolate, !!isolated, toggleIsolate, "md-wide-only", "I"), toggle("bd-ungroup", T.explode, explodeOpen, toggleExplodeCard, "md-wide-only"));
      if (ed) items.push(sep("md-wide-only"));
      items.push.apply(items, steps);
      var more = btn("more", T.more, function () { kit.menu(more, foldedItems()); }, "md-narrow-only");
      items.push(more);
    } else items = steps;
    if (window.hermes && window.hermes.askHere) {
      var ask = h("button", { type: "button", "class": "kit-btn md-ask", title: T.ask, "aria-label": T.ask, html: kit.icon("sparkle") + "<span></span>", onclick: askAbout });
      ask.lastChild.textContent = T.ask;
      items.push(ask);
    }
    pillB.replaceChildren.apply(pillB, items);
    pillB.hidden = !items.length;
  }
  // A view too narrow for every tool folds the last ones into More. Measured, so none is ever cut off whatever the width.
  function fitChrome() {
    app.classList.remove("is-tight", "is-tiny");
    if (pillB.hidden) return;
    if (pillB.scrollWidth + 16 > viewEl.clientWidth) app.classList.add("is-tight");
    if (pillB.scrollWidth + 16 > viewEl.clientWidth) app.classList.add("is-tiny"); // Ask Hermes' words go, its icon stays
  }
  function moveItems() {
    var step = function (key, value, text) { return { on: !!snap.on && snap[key] === value, label: text, onClick: function () { snap.on = true; snap[key] = value; applySnap(); } }; };
    return Object.keys(GIZMO).map(function (m) { return { icon: GIZMO[m].icon, label: T[GIZMO[m].name], keys: GIZMO[m].keys, on: gizmoMode === m, onClick: function () { setGizmo(m); } }; })
      .concat([{ hint: T.snap }, { on: !snap.on, label: T.snapOff, onClick: function () { snap.on = false; applySnap(); } }, { hint: T.snapMove }], [1, 10, 100].map(function (s) { return step("move", s, s + " mm"); }),
        [{ hint: T.snapRot }], [5, 15, 45].map(function (s) { return step("rot", s, s + "\u00b0"); }));
  }
  function addItems() {
    return ["box", "cyl", "sphere", "cone", "prism", "extrude", "lathe"].map(function (k) { return { label: T.addKinds[k], onClick: function () { addPart(k); } }; })
      .concat([{ sep: true }, { icon: "upload", label: T.importBtn, onClick: pickFile }]);
  }
  function foldedItems() {
    return [{ icon: "md-target", on: !!isolated, label: isolated ? T.unisolate : T.isolate, keys: "I", disabled: !isolated && !sel.length, onClick: toggleIsolate }, { icon: "bd-ungroup", on: explodeOpen, label: T.explode, onClick: toggleExplodeCard }]
      .concat(editable() ? [{ sep: true }, { icon: "undo", label: T.undo, keys: "Ctrl+Z", disabled: !undoStack.length, onClick: undo }, { icon: "redo", label: T.redo, keys: "Ctrl+Shift+Z", disabled: !redoStack.length, onClick: redo }] : []);
  }
  var EXP_ICON = { glb: "md-cube", stl: "md-cube", obj: "md-cube", ply: "md-cube", png: "image", csv: "table" };
  function exportItems() { return exportList.map(function (x) { return { icon: EXP_ICON[x.id] || "file", label: x.label, onClick: x.run }; }); }
  function status(kind) {
    statusEl.textContent = !latest ? T.readOnly : kind === "saving" ? T.saving : kind === "saved" ? T.saved : kind === "failed" || kind === "stopped" ? T.notSaved : "";
    saveBtn.hidden = kind !== "failed"; // stopped (changed meanwhile): the newer version loads, no Save to press
    if (kind === "stopped") { stopped = true; attachGizmo(); drawChrome(); }
    if (kind === "saved") setTimeout(function () { if (statusEl.textContent === T.saved) statusEl.textContent = ""; }, 2000);
  }

  // the selection's bar: beside what is selected, gone while the view turns
  function drawSelBar() {
    var shown = sel.length && glOK && !measure.isOn() && !!built;
    selBar.hidden = !shown;
    if (!shown) return;
    var name = sel.length > 1 ? sel.length + " " + T.nSel : nameOf(sel[0]), hidden = sel.every(isHidden);
    var more = btn("more", T.more, function () { kit.menu(more, itemItems(null)); });
    more.setAttribute("aria-haspopup", "menu");
    var items = [h("span", { "class": "md-selname", title: name, text: name }), btn("fitSel", T.focusPart, focusSel, "", "F"), btn("target", T.isolate, toggleIsolate, isolated ? "is-on" : "", "I"),
      btn(hidden ? "eye" : "eyeOff", hidden ? T.show : T.hide, hideSel, "", "H"), window.hermes && window.hermes.comment ? btn("comment", T.comment, commentOn) : null, more].filter(Boolean);
    kit.keepFocus(selBar, function () { selBar.replaceChildren.apply(selBar, items); });
    placeSelBar();
  }
  /** Where the selection's box shows on screen, in the view: {left, top, right, bottom}, or null when it is out of sight. */
  function boxOnScreen(box) {
    var out = { left: Infinity, top: Infinity, right: -Infinity, bottom: -Infinity }, corner = new THREE.Vector3();
    for (var k = 0; k < 8; k++) {
      corner.set(k & 1 ? box.max.x : box.min.x, k & 2 ? box.max.y : box.min.y, k & 4 ? box.max.z : box.min.z);
      var at = screenOf(corner);
      out.left = Math.min(out.left, at.x); out.right = Math.max(out.right, at.x); out.top = Math.min(out.top, at.y); out.bottom = Math.max(out.bottom, at.y);
    }
    return out.right < 0 || out.bottom < 0 || out.left > viewW || out.top > viewH ? null : out;
  }
  var barBox = null; // the selection's box in the world, measured when the bar is drawn
  function placeSelBar() {
    if (selBar.hidden) return;
    barBox = selBox(true);
    keepSelBar(false);
  }
  /** After a frame: the bar goes with what it is about, or waits out of sight while the view moves. */
  function keepSelBar(moving) {
    if (selBar.hidden || !camera) return;
    var rect = !moving && barBox && boxOnScreen(barBox);
    selBar.classList.toggle("is-away", !rect);
    if (!rect) return;
    var at = window.designLogic.placeBy({ left: Math.max(rect.left, 8), top: rect.top, bottom: rect.bottom }, selBar.offsetWidth, selBar.offsetHeight, { left: 4, top: 4, right: viewW - 4, bottom: viewH - 60 }, "above");
    selBar.style.left = at.x + "px"; selBar.style.top = at.y + "px";
  }

  // ------------------------------------------------------------------ menus on a part, an element, a label, the empty view
  function menuAt(x, y, items) {
    var anchor = h("span", { style: "position:fixed;width:1px;height:1px;left:" + x + "px;top:" + (y - 4) + "px" });
    document.body.appendChild(anchor);
    kit.menu(anchor, items, function () { anchor.remove(); });
  }
  /** What can be done with the selection; hit: where on it the menu was opened, or null. */
  function itemItems(hit) {
    var ed = editable(), whole = topSel().length > 0, first = find(sel[0]), part = first && first.part, hidden = sel.every(isHidden), can3d = glOK;
    return [{ icon: "md-fitSel", label: T.focusPart, keys: "F", disabled: !can3d, onClick: focusSel }, { icon: "md-target", label: isolated ? T.unisolate : T.isolate, keys: "I", disabled: !can3d, onClick: toggleIsolate },
      { label: T.ghostOthers, keys: "Shift+I", on: !!isolated && ghostOthers, disabled: !can3d, onClick: toggleGhostOthers }, { label: T.ghost, on: sel.every(function (id) { return ghosted[id]; }), disabled: !can3d, onClick: toggleGhost },
      { icon: hidden ? "eye" : "eyeOff", label: hidden ? T.show : T.hide, keys: "H", onClick: hideSel }, { label: T.showAll, keys: "Shift+H", disabled: !somethingAside(), onClick: showAll }, { sep: true },
      part && part.tag ? { label: T.selectLayer, onClick: function () { setSel(idsWhere(function (p) { return p.tag === part.tag; })); } } : null, part ? { label: T.selectKind, onClick: function () { setSel(idsWhere(function (p) { return p.kind === part.kind; })); } } : null,
      hit && hit.face && !hit.cut ? { icon: "md-section", label: T.cutHere, onClick: function () { cutOnFace(hit); } } : null, { sep: true }]
      .concat(ed && whole ? [{ icon: "copy", label: T.copyPart, keys: "Ctrl+C", onClick: copySel }, { label: T.dup, keys: "Ctrl+D", onClick: dupSel }, { icon: "trash", label: T.del, keys: "Del", onClick: delSel }, { sep: true }] : [],
        window.hermes && window.hermes.comment && can3d ? [{ icon: "comment", label: T.comment, onClick: commentOn }] : [], window.hermes && window.hermes.askHere ? [{ icon: "sparkle", label: T.ask, onClick: askAbout }] : [])
      .filter(Boolean);
  }
  function itemMenu(id, e, row) {
    if (sel.indexOf(id) < 0) setSel([id], true);
    var r = row && !e.clientX && !e.clientY ? row.getBoundingClientRect() : null; // the menu key: at the row
    menuAt(r ? r.left + 24 : e.clientX, r ? r.bottom : e.clientY, itemItems(null));
  }
  function labelItems(entry) {
    var ed = editable();
    return entry.dim != null ? [{ icon: "pencil", label: T.editDim, disabled: !ed, onClick: function () { setTab("views"); measure.editDim(entry.dim, barEl.querySelector(".md-panelbtn")); } }, { icon: "trash", label: T.removeDim, disabled: !ed, onClick: function () { measure.removeDim(entry.dim); } }]
      : [{ icon: "md-dims", label: T.keepDim, disabled: !ed || !!measure.taken()[entry.measure].exploded, onClick: function () { measure.keepAsDimension(entry.measure); } }, { icon: "trash", label: T.removeDim, onClick: function () { measure.remove(entry.measure); } }];
  }
  function emptyItems() {
    return [{ icon: "md-fitAll", label: T.fit, keys: "F", onClick: function () { fitAll(true); } }, { icon: "plus", label: T.saveView, disabled: !editable(), onClick: function () { saveView(T.viewN(views().length + 1)); setTab("views"); } },
      { icon: "eye", label: T.showAll, keys: "Shift+H", disabled: !somethingAside(), onClick: showAll }, { sep: true }, { label: T.selectAll, keys: "Ctrl+A", onClick: selectAll },
      { icon: "bd-paste", label: T.paste, keys: "Ctrl+V", disabled: !editable() || !copied.length, onClick: pasteParts }, { icon: "upload", label: T.importBtn, disabled: !editable(), onClick: pickFile }];
  }
  function openMenu(e) {
    e.preventDefault();
    if (commentPicking || (rightFrom && Math.hypot(e.clientX - rightFrom.x, e.clientY - rightFrom.y) > 5)) return; // a drag with the right button moved the view
    var byKey = !rightFrom && e.button !== 2 && !e.pointerType; // (a finger held down has one)
    rightFrom = null;
    var r = canvas.getBoundingClientRect();
    if (byKey) { var box = sel.length && selBox(true), at = box && boxOnScreen(box); return menuAt(r.left + (at ? clamp((at.left + at.right) / 2, 8, viewW - 8) : viewW / 2), r.top + (at ? clamp((at.top + at.bottom) / 2, 8, viewH - 8) : viewH / 2), sel.length ? itemItems(null) : emptyItems()); }
    var entry = measure.labelAt(e.clientX, e.clientY), p = entry ? null : pick(e.clientX, e.clientY);
    if (entry) return menuAt(e.clientX, e.clientY, labelItems(entry));
    if (!p) return menuAt(e.clientX, e.clientY, emptyItems());
    if (sel.indexOf(p.id) < 0 && sel.indexOf(p.element) < 0) setSel([targetOf(p)]);
    menuAt(e.clientX, e.clientY, itemItems(p.hit));
  }

  // ------------------------------------------------------------------ the docked card
  function panelShown() { return !panelEl.hidden; }
  function togglePanel(on) {
    var next = on == null ? !panelShown() : on;
    if (narrow) sheetOpen = next; else panelHidden = !next;
    renderPanel(); drawChrome();
  }
  function setTab(t) { panel.tab(t); togglePanel(true); }
  function renderPanel() {
    panelEl.hidden = narrow ? !sheetOpen : panelHidden;
    app.classList.toggle("has-sheet", narrow && sheetOpen);
    if (panelEl.hidden) return;
    if (!panel.tab()) panel.tab("props");
    panel.draw();
  }
  function pickId(id, add) {
    if (add) setSel(sel.indexOf(id) >= 0 ? sel.filter(function (x) { return x !== id; }) : sel.concat([id]), true);
    else setSel([id], true);
  }

  // the parameters: a slider changes live values only, its end the model
  var sliding = false;
  function previewParam(name, v) { live[name] = v; refreshParams(); requestBuild(); }
  function commitParam(name, v) {
    if (!editable()) { live[name] = v; refreshParams(); rebuild(); sendView(); return; }
    delete live[name];
    var cur = model.params && model.params[name];
    if (isObj(cur) && cur.v === v) { refreshParams(); rebuild(); return; }
    putParam(name, v);
  }
  function putParam(name, v) {
    edit(function () {
      model.params = model.params || {};
      if (isObj(model.params[name])) model.params[name].v = v; else model.params[name] = v;
    });
  }
  /** A slider of the view's own cards; while it is held the frames are the cheap ones. */
  function viewSlider(attrs, onInput) {
    var slider = window.kitCard.slider(attrs);
    slider.addEventListener("pointerdown", function () { sliding = true; });
    slider.addEventListener("input", function () { onInput(+slider.value); });
    ["change", "pointercancel", "blur"].forEach(function (end) { slider.addEventListener(end, function () { if (sliding) { sliding = false; restSoon(); } }); });
    return slider;
  }

  // ------------------------------------------------------------------ three setup
  var THREE = null, renderer = null, canvas = null, scene = null, persp = null, ortho = null, camera = null, controls = null, tc = null, tcHelper = null;
  var pivot = null, labels = null, helpers = null, gridScene = null, gridGrp = null, dimsGrp = null, measGrp = null, secGrp = null, lineMats = [];
  var viewW = 1, viewH = 1, orthoH = 1000, sphere = null, TH = {};
  var keyLight = null, KEY_DIR = null, shadowPlane = null;
  var lit = null; // the light of the scene, being made
  var drawing = null, quality = window.modelQuality("auto"); // drawing.js: the model in few draw calls; quality.js: how good a moving frame may be
  function loadThree() {
    if (window.THREE && window.THREE.WebGLRenderer) return Promise.resolve(window.THREE);
    if (!window.hermes || !window.hermes.vendor) return Promise.reject(new Error(T.noLib));
    return window.hermes.vendor("three.bundle.js").then(function (src) {
      (0, eval)(src + "\n//# sourceURL=vendor/three.bundle.js");
      if (!window.THREE || !window.THREE.WebGLRenderer) throw new Error(T.noLib);
      return window.THREE;
    });
  }
  function initGL() {
    THREE = window.THREE;
    THREE.Object3D.DEFAULT_UP.set(0, 0, 1);
    try {
      renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true, powerPreference: "high-performance" });
      if (!renderer.getContext()) return false;
    } catch (e) { renderer = null; return false; }
    renderer.setPixelRatio(fullRatio());
    renderer.setClearColor(0x000000, 0);
    renderer.localClippingEnabled = true;
    renderer.toneMapping = THREE.NeutralToneMapping != null ? THREE.NeutralToneMapping : THREE.ACESFilmicToneMapping;
    canvas = renderer.domElement;
    canvas.className = "md-canvas kit-surface"; canvas.tabIndex = 0; canvas.setAttribute("aria-label", "3D");
    viewEl.insertBefore(canvas, viewEl.firstChild);
    scene = new THREE.Scene();
    scene.matrixWorldAutoUpdate = false; // thousands of parts stand still: placeAll() and draw() bring up to date what moved
    drawing = window.modelDrawing(THREE); scene.add(drawing.group);
    lit = pause().then(makeEnv);
    if ("environmentIntensity" in scene) scene.environmentIntensity = 0.85;
    scene.add(new THREE.HemisphereLight(0xffffff, 0x8a8a8a, 0.55));
    KEY_DIR = new THREE.Vector3(-1.2, -2, 3);
    keyLight = new THREE.DirectionalLight(0xffffff, 1.5); keyLight.position.copy(KEY_DIR); scene.add(keyLight);
    keyLight.shadow.mapSize.set(2048, 2048);
    renderer.shadowMap.type = THREE.PCFShadowMap;
    renderer.shadowMap.autoUpdate = false; // the light stands still: the shadow is drawn again only when what casts it changes (moved())
    var fill = new THREE.DirectionalLight(0xffffff, 0.45); fill.position.set(2, 1.5, 0.8); scene.add(fill);
    persp = new THREE.PerspectiveCamera(40, 1, 1, 1e6);
    ortho = new THREE.OrthographicCamera(-1, 1, 1, -1, -1e6, 1e6);
    persp.up.set(0, 0, 1); ortho.up.set(0, 0, 1);
    camera = persp;
    camera.position.set(3000, -4000, 2500);
    controls = new THREE.OrbitControls(camera, canvas);
    controls.enableDamping = true; controls.dampingFactor = 0.14;
    controls.screenSpacePanning = true; controls.zoomToCursor = true;
    controls.rotateSpeed = 0.8; controls.minDistance = 0.5; controls.maxDistance = 5e6;
    controls.addEventListener("change", invalidate);
    controls.addEventListener("start", function () { interacting = true; tipEl.hidden = true; leftView(); invalidate(); });
    controls.addEventListener("end", function () { interacting = false; restSoon(); invalidate(); });
    helpers = new THREE.Group(); helpers.name = "md-helpers"; scene.add(helpers);
    // the grid is drawn in a pass of its own before the model, then the depth is cleared: parts always cover it
    gridScene = new THREE.Scene(); gridGrp = new THREE.Group(); gridScene.add(gridGrp);
    renderer.autoClear = false;
    dimsGrp = new THREE.Group(); measGrp = new THREE.Group(); secGrp = new THREE.Group();
    helpers.add(dimsGrp, measGrp, secGrp);
    pivot = new THREE.Object3D(); scene.add(pivot);
    tc = new THREE.TransformControls(camera, canvas);
    tc.setSize(0.85);
    tcHelper = tc.getHelper ? tc.getHelper() : tc;
    scene.add(tcHelper);
    tc.addEventListener("change", invalidate);
    tc.addEventListener("dragging-changed", function (e) { controls.enabled = !e.value; if (e.value) dragStart(); else dragEnd(false); });
    tc.addEventListener("objectChange", dragMove);
    applySnap();
    labels = new THREE.CSS2DRenderer();
    labels.domElement.className = "md-labels";
    viewEl.insertBefore(labels.domElement, canvas.nextSibling);
    themeColors();
    new ResizeObserver(resize).observe(viewEl);
    resize();
    bindPointer();
    // The GPU may drop the context (a driver reset, too many contexts): draw nothing until it is back, then
    // build the studio light and the model again, as their GPU copies are gone.
    canvas.addEventListener("webglcontextlost", function (e) { e.preventDefault(); contextLost = true; if (raf) { cancelAnimationFrame(raf); raf = 0; } });
    canvas.addEventListener("webglcontextrestored", function () {
      contextLost = false;
      if (scene.environment) scene.environment.dispose();
      if (shadowPlane) shadowPlane.material.needsUpdate = true;
      whole = null;
      makeEnv().then(function () { rebuild(); invalidate(); });
    });
    return true;
  }
  /** Image-based light without files: a soft studio (grey gradient dome, an overhead softbox, a key and a
   *  rim panel) rendered once through PMREM, so metals have something to reflect. Without a graphics card its shaders take
   *  most of a second to build: they are built beside the page (a first run only collects them), then used. */
  function makeEnv() {
    var pm = new THREE.PMREMGenerator(renderer), s = new THREE.Scene(), trash = [];
    var geo = new THREE.SphereGeometry(50, 48, 24), pos = geo.attributes.position, col = [];
    for (var i = 0; i < pos.count; i++) {
      var z = pos.getZ(i) / 50, c = z < 0 ? 0.16 + 0.3 * (1 + z) : 0.46 + 0.42 * z;
      col.push(c, c, c * 1.02);
    }
    geo.setAttribute("color", new THREE.Float32BufferAttribute(col, 3));
    var dome = new THREE.Mesh(geo, new THREE.MeshBasicMaterial({ vertexColors: true, side: THREE.BackSide }));
    s.add(dome); trash.push(dome);
    function panel(w, hh, x, y, z, k) {
      var m = new THREE.Mesh(new THREE.PlaneGeometry(w, hh), new THREE.MeshBasicMaterial({ color: new THREE.Color().setScalar(k), side: THREE.DoubleSide }));
      m.position.set(x, y, z); m.lookAt(0, 0, 0); s.add(m); trash.push(m);
    }
    panel(46, 46, 0, 0.5, 44, 2.6);
    panel(24, 34, -36, -30, 14, 4.5);
    panel(16, 30, 38, 28, 10, 2.2);
    panel(60, 6, 0, 46, 2, 1.4);
    var materials = new Set(), box = new THREE.BoxGeometry(), asked = new THREE.Scene();
    pm._renderCube = function (target, lod, material) { materials.add(material); }; // three.js 0.187 (the vendored one)
    var unused = pm.fromScene(s, 0.035);
    delete pm._renderCube;
    materials.forEach(function (material) { asked.add(new THREE.Mesh(box, material)); });
    renderer.setRenderTarget(unused);
    var ready = shadersBuilt(asked, persp || new THREE.PerspectiveCamera());
    renderer.setRenderTarget(null);
    return ready.then(function () {
      if (contextLost) return;
      scene.environment = pm.fromScene(s, 0.035).texture;
      unused.dispose(); box.dispose(); pm.dispose();
      trash.forEach(function (m) { m.geometry.dispose(); m.material.dispose(); });
      return new Promise(function (done) { whenDrawn(performance.now(), done); });
    });
  }
  /** What is drawn, one thing for each shader it needs: compile() takes as long for 8,000 elements of one material as for 8,000 materials. */
  function onePerShader() {
    var found = new Map();
    scene.traverse(function (o) {
      if (o.material && o.layers.test(camera.layers)) [].concat(o.material).forEach(function (m) { found.set(m.uuid + !!o.isInstancedMesh + !!o.isSkinnedMesh, o); });
    });
    return { traverse: function (each) { found.forEach(each); }, traverseVisible: function () {} };
  }
  /** Once the shaders of these things are built, without holding up the page (or after SHADERS_MS: then the first frame waits). */
  var SHADERS_MS = 5000;
  function shadersBuilt(things, forCamera, inScene) {
    return Promise.race([renderer.compileAsync(things, forCamera, inScene || null), new Promise(function (done) { setTimeout(done, SHADERS_MS); })]);
  }
  // theme: colours for the grid, the dimension lines and the measure line, from Hermes' CSS variables
  var probe = h("span", { style: "display:none" });
  document.body.appendChild(probe);
  function cssColor(name, fallback) {
    probe.style.color = ""; probe.style.color = "var(" + name + ")";
    var s = getComputedStyle(probe).color || "", m = /color\(srgb\s+([\d.]+)\s+([\d.]+)\s+([\d.]+)/.exec(s), c = new THREE.Color(fallback);
    if (m) c.setRGB(+m[1], +m[2], +m[3], THREE.SRGBColorSpace);
    else if ((m = /rgba?\(\s*([\d.]+)[,\s]+([\d.]+)[,\s]+([\d.]+)/.exec(s))) c.setRGB(m[1] / 255, m[2] / 255, m[3] / 255, THREE.SRGBColorSpace);
    return c;
  }
  /** WCAG contrast of two colours (three.js keeps them linear, as the luminance formula wants). */
  function contrast(a, b) {
    var lum = function (c) { return 0.2126 * c.r + 0.7152 * c.g + 0.0722 * c.b; }, la = lum(a), lb = lum(b);
    return (Math.max(la, lb) + 0.05) / (Math.min(la, lb) + 0.05);
  }
  /** Every theme-derived colour of the 3D view; run again whenever Hermes' theme (or a skin) changes. */
  function themeColors() {
    if (!THREE) return;
    TH = { fg: cssColor("--color-fg", 0x0f1720), fg2: cssColor("--color-fg-secondary", 0x334155), bg: cssColor("--color-bg", 0xf5f7fa), accent: cssColor("--color-accent", 0x0d9488) };
    // a skin may name its own selection colour; without one the selection takes the accent
    var hasSelection = !!getComputedStyle(document.documentElement).getPropertyValue("--color-selection").trim();
    TH.selection = hasSelection ? cssColor("--color-selection", TH.accent) : TH.accent;
    TH.axis = { x: cssColor("--md-x", TH.fg), y: cssColor("--md-y", TH.fg), z: cssColor("--md-z", TH.fg) };
    // the letter on each axis dot: the theme's text or background colour, whichever stands out more on that dot
    TH.axisInk = {};
    Object.keys(TH.axis).forEach(function (k) {
      var dot = TH.axis[k];
      TH.axisInk[k] = "#" + (contrast(dot, TH.fg) >= contrast(dot, TH.bg) ? TH.fg : TH.bg).getHexString();
    });
    TH.dark = TH.bg.getHSL({}, THREE.SRGBColorSpace).l < 0.4; // lightness as the eye sees it (sRGB), not the linear one
    axesQuat = null;
    if (gridGrp && bbox) { gridKey = ""; updateGrid(); }
    clearLooks(); recolorEdges(); measure.drawDims(); measure.redraw(); sections.redraw(); paint();
    invalidate();
  }
  kit.hostTheme(function () { setTimeout(themeColors, 0); });
  new MutationObserver(function () { themeColors(); }).observe(document.documentElement, { attributes: true, attributeFilter: ["data-theme", "style"] });
  if (window.matchMedia) { var mq = window.matchMedia("(prefers-color-scheme: dark)"); if (mq.addEventListener) mq.addEventListener("change", themeColors); }

  // render on demand: a frame when something changed, frames while orbiting, damping or animating
  var raf = 0, need = false, inFrame = false, warming = false, interacting = false, anim = null, contextLost = false;
  /** A shape moved, came or went: a new frame, its shadow too. */
  function moved() { if (renderer) renderer.shadowMap.needsUpdate = true; redrawn(); }
  /** What the shapes wear changed, or which of them show. */
  function redrawn() { drawnStale = true; invalidate(); }
  function invalidate() { need = true; if (!raf && !inFrame && renderer && !contextLost && !leaving && !warming) raf = requestAnimationFrame(frame); }
  function frame(now) {
    raf = 0;
    if (leaving || warming) return;
    inFrame = true;
    var keep = false, drew = need;
    if (anim) keep = stepAnim(now) || keep;
    if (clipsPlaying) { stepClips(now); moved(); keep = true; }
    if (controls && controls.update()) { need = true; keep = true; }
    if (need) {
      need = false; drew = true;
      if (lastTick) quality.gap(now - lastTick, now);
      render(keep || interacting || !!lastTick);
    }
    inFrame = false;
    var goesOn = keep || interacting || need;
    lastTick = goesOn && drew ? now : 0;
    if (goesOn) raf = requestAnimationFrame(frame);
    if (panelDue) { panelDue = false; setTimeout(drawDuePanel, 0); }
  }
  // A picture at rest is always whole. While something moves (and first of all after a change of a model whose whole
  // picture takes long) quality.js says how much less a frame holds; REST_MS after the last such frame the whole one comes.
  var REST_MS = 200, lastTick = 0, restTimer = 0, wholeDue = false, drawnStale = false, shadowStale = false;
  function fullRatio() { return Math.min(window.devicePixelRatio || 1, quality.choice() === "fast" ? 1 : 2); }
  function restSoon() {
    clearTimeout(restTimer);
    restTimer = setTimeout(function () {
      if (interacting || dragging() || lastTick) return restSoon();
      quality.ended(performance.now());
      wholeDue = true; invalidate();
    }, REST_MS);
  }
  /** Something is held and dragged: the gizmo, a slider, a section's handle. */
  function dragging() { return sliding || !!drag || sections.held(); }
  function render(moving) {
    if (!renderer || contextLost) return;
    reachGrid();
    updateClipRange();
    var less = moving || dragging() || (!wholeDue && quality.heavy()) ? quality.moving() : null, ratio = fullRatio() * (less ? less.ratio : 1);
    var inPieces = !less && !moving && (quality.heavy() || triangles() > BIG_TRIANGLES);
    if (!inPieces && renderer.getPixelRatio() !== ratio) renderer.setPixelRatio(ratio);
    wholeDue = false; wholeRun++;
    if (less) {
      // the ground shadow waits for the whole picture
      if (renderer.shadowMap.needsUpdate) { shadowStale = true; renderer.shadowMap.needsUpdate = false; }
      placeAll(); drawing.drawLess(camera, viewH * ratio, less, function () { draw(true); }); restSoon();
    } else {
      clearTimeout(restTimer);
      if (shadowStale) { shadowStale = false; renderer.shadowMap.needsUpdate = true; }
      if (inPieces) showInPieces();
      else { var began = performance.now(); draw(true); if (!moving) timeWhole(began); }
    }
    labels.render(helpers, camera);
    drawAxes(); sections.place(); measure.place(); keepSelBar(moving || dragging());
  }
  function showInPieces() {
    var ratio = fullRatio();
    drawInPieces(Math.floor(viewW * ratio), Math.floor(viewH * ratio), true, function (show, ms) {
      if (renderer.getPixelRatio() !== ratio) renderer.setPixelRatio(ratio);
      show();
      quality.rested(ms, performance.now()); idleWork();
    });
  }
  /** Calls done(ms since began) once the graphics card (or the processor standing in for it) has drawn all it was given. */
  function whenDrawn(began, done) {
    var gl = renderer.getContext(), fence = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0);
    gl.flush();
    setTimeout(function ask() {
      if (!renderer || contextLost) return;
      if (gl.clientWaitSync(fence, 0, 0) === gl.TIMEOUT_EXPIRED) return setTimeout(ask, 4);
      gl.deleteSync(fence);
      done(performance.now() - began);
    }, 4);
  }
  /** How long a whole picture takes until its last pixel: what quality.js starts a movement from. */
  var timing = false, programsSeen = 0;
  function timeWhole(began) {
    if (timing) return;
    var first = renderer.info.programs.length !== programsSeen;
    programsSeen = renderer.info.programs.length; timing = true;
    whenDrawn(began, function (ms) {
      timing = false;
      if (first) return restSoon(); // that one made its shaders too: the next one tells
      quality.rested(ms, performance.now());
      idleWork();
    });
  }
  // A whole picture that takes long is drawn into a buffer of its own, a piece at a time, so the page answers in between,
  // and shown when it is whole; until then the last cheap frame stays. Any newer frame stops it.
  var BIG_TRIANGLES = 300000, PIECE_TRIANGLES = 100000, PIECE_EASY_MS = 12, pieceTriangles = PIECE_TRIANGLES, wholeRun = 0, whole = null;
  /** aids: with the grid, the dimensions and the gizmo. done(show, ms): show() puts it on the canvas.
   *  stopped(): a newer frame came first. */
  function drawInPieces(w, hh, aids, done, stopped) {
    placeAll();
    var run = wholeRun, sum = 0, parts = drawing.pieces(pieceTriangles);
    if (!whole) {
      var target = new THREE.WebGLRenderTarget(w, hh, { samples: 4 });
      target.texture.colorSpace = THREE.SRGBColorSpace; target.isXRRenderTarget = true; // drawn with the canvas' own shaders, colours as on it
      target.texture.internalFormat = "RGBA8"; // three.js would give it another format than its own four samples a pixel: nothing would be copied over
      whole = { target: target, scene: new THREE.Scene(), camera: new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1), away: new THREE.PerspectiveCamera(1, 1, 1e-3, 2e-3) };
      whole.scene.add(new THREE.Mesh(new THREE.PlaneGeometry(2, 2), new THREE.ShaderMaterial({ uniforms: { picture: { value: target.texture } }, depthTest: false, depthWrite: false, blending: THREE.NoBlending, toneMapped: false,
        vertexShader: "varying vec2 at; void main() { at = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }", fragmentShader: "uniform sampler2D picture; varying vec2 at; void main() { gl_FragColor = texture2D(picture, at); }" })));
    }
    whole.target.setSize(w, hh);
    var own = [helpers, tcHelper, shadowPlane].filter(Boolean);
    var alone = function (draw) { // without the page's own things
      var shown = own.map(function (o) { return o.visible; });
      own.forEach(function (o) { o.visible = false; });
      try { draw(); } finally { own.forEach(function (o, i) { o.visible = shown[i]; }); }
    };
    var show = function () { renderer.render(scene, camera); };
    var steps = [function () {
      renderer.clear();
      if (aids && gridGrp.visible) { renderer.render(gridScene, camera); renderer.clearDepth(); }
      placeOwn();
      if (renderer.shadowMap.enabled && renderer.shadowMap.needsUpdate) alone(function () { renderer.render(scene, whole.away); }); // the shadow alone
    }].concat(parts.solid.map(function (piece) { return function () { alone(function () { piece(show); }); }; }), function () { if (aids) parts.rest(show); else alone(function () { parts.rest(show); }); });
    (function next() {
      if (!renderer || contextLost) return;
      if (run !== wholeRun) { if (stopped) stopped(); return; }
      var began = performance.now(), step = steps.shift();
      if (!step) return done(function () { renderer.render(whole.scene, whole.camera); }, sum);
      renderer.setRenderTarget(whole.target);
      try { step(); } finally { renderer.setRenderTarget(null); }
      whenDrawn(began, function (ms) {
        sum += ms;
        if (ms < PIECE_EASY_MS && steps.length > 2) pieceTriangles = Math.min(pieceTriangles * 1.5, 2e6);
        requestAnimationFrame(next); // the page's own frame (and with it the mouse) gets its turn between two pieces
      });
    })();
  }
  /** Brings the places and the drawing up to the model as it is now. */
  function placeAll() {
    if (!drawnStale || !root) return;
    drawnStale = false;
    root.updateMatrixWorld();
    drawing.sync(root, sections.any() && displayMode === "shaded" ? capMat : null);
  }
  function placeOwn() { scene.children.forEach(function (child) { if (child !== root && child !== drawing.group) child.updateMatrixWorld(); }); }
  function draw(grid) {
    placeAll(); placeOwn();
    renderer.clear();
    if (grid && gridGrp.visible) { renderer.render(gridScene, camera); renderer.clearDepth(); }
    renderer.render(scene, camera);
  }
  function resize() {
    if (!renderer) return;
    var before = viewW * viewH;
    viewW = Math.max(1, viewEl.clientWidth); viewH = Math.max(1, viewEl.clientHeight);
    if (Math.abs(viewW * viewH / before - 1) > 0.25) quality.forget(triangles() > BIG_TRIANGLES);
    fitChrome();
    renderer.setSize(viewW, viewH);
    labels.setSize(viewW, viewH);
    setAspect(viewW / viewH);
    lineMats.forEach(function (m) { m.resolution.set(viewW, viewH); });
    invalidate();
  }
  function setAspect(a) {
    persp.aspect = a; persp.updateProjectionMatrix();
    ortho.top = orthoH / 2; ortho.bottom = -orthoH / 2; ortho.left = -orthoH / 2 * a; ortho.right = orthoH / 2 * a;
    ortho.updateProjectionMatrix();
  }
  /** near/far hugging the scene's sphere (the model and the grid), for depth precision at any scale. */
  function updateClipRange() {
    if (!sphere) return;
    var dc = camera.position.distanceTo(sphere.center), r = sphere.radius * 1.05 + 1;
    if (camera.isPerspectiveCamera) { camera.near = Math.max(dc - r, (dc + r) * 2e-5, 0.01); camera.far = dc + r; }
    else { camera.near = dc - r; camera.far = dc + r; }
    camera.updateProjectionMatrix();
  }

  // ------------------------------------------------------------------ build glue
  // After an edit or a selection the picture comes first, then the card.
  var panelDue = false, toReveal = null;
  function drawDuePanel() {
    renderPanel();
    if (toReveal) tree.reveal(toReveal);
    toReveal = null;
  }
  var building = false, buildAgain = false, firstBuild = true, buildRaf = 0, pendingPlace = null, pendingSel = null;
  var firstDone = false; // the first build is on screen (or failed): the host's ready
  function firstShown() { if (!firstDone) { firstDone = true; kit.ready(); } }
  function requestBuild() { if (!buildRaf) buildRaf = requestAnimationFrame(function () { buildRaf = 0; rebuild(); }); }
  function rebuild() {
    if (!THREE || !MK) { collectProblems(); return; }
    if (building || leaving) { buildAgain = true; return; }
    building = true; buildAgain = false;
    var vals = Object.keys(live).length ? Object.assign({}, live) : undefined;
    Promise.resolve().then(function () { return MK.build(model, { files: C.files, values: vals, previous: built, sliced: firstBuild }); })
      .then(firstBuild ? pause : null).then(swap, function (e) { collectProblems([{ path: "model", msg: errText(e) }]); if (!sliding) renderPanel(); })
      .then(function () { building = false; firstShown(); if (buildAgain && !leaving) rebuild(); }, function (e) { building = false; firstShown(); console.error(e); });
  }
  // A slider drag only changes live values, never model.json: its validation is reused until the drag ends.
  var validated = null;
  function validateModel() {
    if (!MK) return [];
    try { return MK.validate(model, C.files) || []; } catch (e) { return [{ path: "model", msg: errText(e) }]; }
  }
  function collectProblems(extra) {
    var list = [], seen = {};
    var add = function (x) {
      if (!x) return;
      var k = (x.part || "") + "|" + (x.path || "") + "|" + (x.msg || "");
      if (seen[k]) return; seen[k] = 1; list.push(x);
    };
    if (!sliding || !validated) validated = validateModel();
    walk(parts(), null, function (part) { if (importing.refused[part.src]) add({ part: part.id, path: "src", msg: importing.refused[part.src] }); });
    validated.concat(P.problems || [], built && built.problems || []).forEach(function (x) {
      var f = x.part && find(x.part), unread = f && /\.ifc$/i.test(f.part.src) && C.files[f.part.src] != null && /(^|\.)src$/.test(x.path); // still on its way in, or the reason above says it
      if (!unread) add(x);
    });
    (extra || []).forEach(add);
    probs = list;
    badParts = {};
    probs.forEach(function (x) { if (x.part) badParts[x.part] = 1; });
  }
  function normBox(bb) {
    if (!bb || !bb.min || !bb.max) return null;
    var v = function (a) { return Array.isArray(a) ? new THREE.Vector3(+a[0], +a[1], +a[2]) : new THREE.Vector3(+a.x, +a.y, +a.z); };
    var b = new THREE.Box3(v(bb.min), v(bb.max));
    return [b.min.x, b.min.y, b.min.z, b.max.x, b.max.y, b.max.z].every(isFinite) && !b.isEmpty() ? b : null;
  }
  function swap(b) {
    if (!b || !b.root) return;
    clearLooks();
    if (!built || Math.abs((b.stats.triangles || 1) / (built.stats.triangles || 1) - 1) > 0.25) quality.forget(b.stats.triangles > BIG_TRIANGLES);
    if (built) {
      endExploded();
      if (scene) scene.remove(built.root);
      try { MK.dispose(built); } catch (e) { console.warn(e); }
    }
    built = b; root = b.root;
    records = new Map(b._records.map(function (r) { return [r.id, r]; }));
    if (scene) scene.add(root);
    recolorEdges();
    root.updateMatrixWorld(true);
    bbox = normBox(b.stats && b.stats.bbox) || new THREE.Box3().setFromObject(root);
    if (bbox.isEmpty()) bbox = null;
    sel = sel.filter(exists);
    if (hover && !exists(hover)) hover = null;
    collectProblems();
    if (pendingPlace && placeImported()) return;
    if (pendingSel) { sel = pendingSel.filter(exists); pendingSel = null; }
    if (isolated) { isolated = isolated.filter(exists); if (!isolated.length) isolated = null; }
    if (!renderer) { firstBuild = pendingFit = false; if (!sliding) renderPanel(); drawChrome(); sendView(); storeQuantities(); return; } // no WebGL: the card, the tree and the amounts
    applyVisibility(); applyExplode(); drawExplodeCard(); applyClip(); paint(); updateGrid(); measure.drawDims(); measure.redraw(); sections.redraw(); updateShadow(); setupAnimations(); moved();
    if (!drag) attachGizmo();
    var first = firstBuild;
    if (firstBuild) { firstBuild = false; startView(); msgEl.hidden = !!parts().length; if (!parts().length) msgEl.replaceChildren(h("div", { text: T.empty })); firstPreview(); }
    else msgEl.hidden = true;
    if (pendingFit) { pendingFit = false; fitAll(true); }
    if (firstDone) panelDue = !sliding; else renderPanel();
    drawChrome(); sendView(); invalidate();
    idleWork(); storeQuantities();
    if (!first) return;
    warming = true; placeAll();
    return shadersBuilt(onePerShader(), camera, scene).then(function () { warming = false; invalidate(); });
  }
  /** What big meshes need for picking (their trees) and for moving frames (coarse copies), made in slices while nothing else
   *  goes on. Until its trees are there a big model shows no hover; a click makes the one it needs. */
  var SLICE_MS = 8, idleTimer = 0, treesReady = true;
  function idleWork() {
    if (!root) return;
    var missing = window.modelPicking.missingTrees(root);
    treesReady = !missing.length;
    clearTimeout(idleTimer);
    idleTimer = setTimeout(function next() {
      if (!renderer) return;
      if (interacting || dragging()) { idleTimer = setTimeout(next, REST_MS); return; }
      var until = performance.now() + SLICE_MS, more = true;
      if (missing.length) { if (window.modelPicking.growTree(missing[0], until)) { missing.shift(); treesReady = !missing.length; } }
      else more = !!quality.moving() && drawing.growCoarse(until);
      if (more) idleTimer = setTimeout(next, 0);
    }, 200);
  }
  /** The amounts of the version on screen, measured once while the page is idle and kept for Hermes (ha_read). */
  var quantitiesTimer = 0;
  function storeQuantities() {
    clearTimeout(quantitiesTimer);
    var storage = window.hermes && window.hermes.storage;
    if (!storage) return;
    quantitiesTimer = setTimeout(function () {
      var of = built, version = C.version;
      var fits = function () { return built === of && C.version === version && latest && !saves.pending() && !Object.keys(live).length; };
      if (!fits()) return;
      storage.get(QUANTITIES_KEY).then(function (kept) {
        if (kept && kept.version === version) return;
        return window.modelQuantities.tableWhenIdle(MK, of, fits).then(function (rows) {
          if (rows) return storage.set(QUANTITIES_KEY, window.modelQuantities.forHermes(rows, version, of.outside));
        });
      }).catch(function (e) { console.warn("model: the amounts were not kept: " + errText(e)); });
    }, 1500);
  }
  var QUANTITIES_KEY = "model:quantities"; // model_reads.py reads it
  /** The builder's crisp edges (drawn where its own rules and triangle budget allow) take the theme's text colour. */
  function recolorEdges() {
    if (!root || !TH.fg) return;
    root.traverse(function (o) {
      var m = o.userData.edges && (o.userData.mdOrig || o.material);
      if (m && m.color) m.color.copy(TH.fg);
    });
    invalidate();
  }
  var ghosts = []; // the objects shown faintly now
  function setGhost(id) { objectsOf(id).forEach(function (o) { o.userData.mdGhost = true; ghosts.push(o); }); }
  function applyVisibility() {
    if (!built) return;
    var had = ghosts.length;
    ghosts.forEach(function (o) { delete o.userData.mdGhost; });
    ghosts = [];
    var index = partIndex();
    // isolating shows the isolated parts, what is inside them and the groups that hold them
    var isolatedSet = null, holders = null;
    if (isolated) {
      isolatedSet = Object.create(null); holders = Object.create(null);
      isolated.forEach(function (id) {
        isolatedSet[id] = true;
        var element = elementOf(id), up = element ? index[element.part] && index[element.part].part : index[id] && index[id].parent;
        while (up) { holders[up.id] = true; up = index[up.id] && index[up.id].parent; }
      });
    }
    var insideIsolated = function (id) {
      var entry = index[id];
      while (entry) {
        if (isolatedSet[entry.part.id]) return true;
        entry = entry.parent && index[entry.parent.id];
      }
      return false;
    };
    Object.keys(built.byId || {}).forEach(function (id) {
      var f = index[id], record = records.get(id);
      if (!f) return;
      var shown = !f.part.hidden && !localHidden[id] && !(f.part.tag && layerOff[f.part.tag]);
      var aside = isolatedSet && !holders[id] && !insideIsolated(id);
      if (aside && !ghostOthers) shown = false;
      objectsOf(id).forEach(function (o) { o.visible = shown; });
      if (shown && ((aside && f.part.kind !== "group") || ghosted[id])) setGhost(id);
      if (record && record.elements) showElements(record, new Set(hiddenKeys(f.part)), isolatedSet && holders[id] && !insideIsolated(id) ? isolatedSet : null);
    });
    if (had || ghosts.length) paint();
    moved();
  }
  /** Which elements of a file part show: all but the hidden ones; with `only`, those in it, what they hold and what holds them
      (the rest faintly, when the others are to be faint).
      shortcut: a shape a holder has of its own shows with it, split it off in the file when that disturbs */
  function showElements(record, hiddenSet, only) {
    var elements = record.elements, inside = [], holds = [], i;
    if (only) {
      elements.forEach(function (e, k) { inside[k] = !!only[record.id + "/" + e.key] || !!inside[e.parent]; });
      for (i = elements.length - 1; i >= 0; i--) if ((inside[i] || holds[i]) && elements[i].parent >= 0) holds[elements[i].parent] = true;
    }
    elements.forEach(function (e, k) {
      var id = record.id + "/" + e.key, aside = !!only && !inside[k] && !holds[k], shown = !hiddenSet.has(e.key) && !localHidden[id] && (!aside || ghostOthers);
      objectsOf(id).forEach(function (o) { o.visible = shown; });
      if (shown && (aside || ghosted[id])) setGhost(id);
    });
  }
  /** The part an object belongs to and, in a file part, the element: {id, element (its id, or null)}. */
  function ownerOf(o) {
    for (var index = null; o; o = o.parent) {
      if (index == null && o.userData.element != null) index = o.userData.element;
      if (o.userData.partId == null) continue;
      var id = String(o.userData.partId), record = records.get(id), element = index != null && record && record.elements && record.elements[index];
      return { id: id, element: element ? id + "/" + element.key : null };
    }
    return null;
  }
  function visibleChain(o) { while (o) { if (!o.visible) return false; o = o.parent; } return true; }

  // ------------------------------------------------------------------ grid and axes
  /** How many times the grid's own reach (whole doublings, 1 to GRID_FAR) covers r times it. */
  function farOf(r) { return r <= 1 ? 1 : Math.min(GRID_FAR, Math.pow(2, Math.ceil(Math.log2(r)))); }
  /** The grid as far as the view reaches on its ground: the farthest of the view's corners there from its middle (a
   *  corner past the horizon, or an edge-on view's: as far as it goes). Drawn again only when that changes its size. */
  var gridPlane = null, gridRay = null, gridHit = null;
  function reachGrid() {
    if (!gridAt) return;
    gridPlane = gridPlane || new THREE.Plane(); gridRay = gridRay || new THREE.Raycaster(); gridHit = gridHit || new THREE.Vector3();
    gridPlane.set(new THREE.Vector3(0, 0, 1), -gridAt.z);
    var far = 0;
    for (var i = 0; i < 4; i++) {
      gridRay.setFromCamera(new THREE.Vector2(i % 2 ? 1 : -1, i < 2 ? -1 : 1), camera);
      var hit = gridRay.ray.intersectPlane(gridPlane, gridHit);
      far = Math.max(far, hit ? Math.max(Math.abs(hit.x - gridAt.cx), Math.abs(hit.y - gridAt.cy)) : Infinity);
    }
    if (gridAt.near * farOf(far / gridAt.near) === gridAt.half) return;
    gridReach = far; updateGrid();
  }
  // The grid as far as the view reaches on the ground, up to GRID_FAR times the model's own (V6s: a Top view wider than
  // the model showed the grid ending 488 px in, a plain band past it), its minor lines up to GRID_MINOR times (past
  // that only the major lines, dense ones far off are noise): in whole doublings, so a pan or a zoom draws it again
  // only past one.
  var gridKey = "", gridAt = null, gridReach = 0, GRID_FAR = 16, GRID_MINOR = 4;
  function updateGrid() {
    if (!gridGrp) return;
    var b = bbox || new THREE.Box3(new THREE.Vector3(-500, -500, 0), new THREE.Vector3(500, 500, 500));
    var size = Math.max(b.max.x - b.min.x, b.max.y - b.min.y, (b.max.z - b.min.z) * 0.5, 1);
    var minor = Math.pow(10, Math.floor(Math.log10(size / 10))), major = minor * 10;
    var near = Math.max(2, Math.ceil(size * 0.9 / major + 0.5)) * major;
    var cx = Math.round((b.min.x + b.max.x) / 2 / major) * major, cy = Math.round((b.min.y + b.max.y) / 2 / major) * major;
    var z = Math.min(0, b.min.z) - minor * 0.01;
    var half = near * farOf(gridReach / near);
    gridAt = { cx: cx, cy: cy, z: z, near: near, half: half };
    var key = [minor, near, half, cx, cy, z].join(",");
    var all = new THREE.Box3(new THREE.Vector3(cx - half, cy - half, z), new THREE.Vector3(cx + half, cy + half, z)).union(b);
    sphere = all.getBoundingSphere(new THREE.Sphere());
    if (key === gridKey) return;
    gridKey = key;
    gridGrp.children.slice().forEach(function (c) { gridGrp.remove(c); c.geometry.dispose(); c.material.dispose(); });
    var lines = { minor: [], major: [], x: [], y: [] };
    var fine = Math.min(half, near * GRID_MINOR), n = Math.round(half / minor), nn = Math.round(fine / minor);
    for (var i = -n; i <= n; i++) {
      // the minor lines as far as they go; the major lines and the axes as far as the grid goes
      var v = i * minor, isMajor = i % 10 === 0, ax = cy + v === 0, ay = cx + v === 0, round = Math.abs(i) <= nn;
      var ex = ax || isMajor ? half : fine, ey = ay || isMajor ? half : fine;
      if (ax || isMajor || round) (ax ? lines.x : isMajor ? lines.major : lines.minor).push(cx - ex, cy + v, z, cx + ex, cy + v, z);
      if (ay || isMajor || round) (ay ? lines.y : isMajor ? lines.major : lines.minor).push(cx + v, cy - ey, z, cx + v, cy + ey, z);
    }
    var mk = function (arr, color, op) {
      if (!arr.length) return;
      var g = new THREE.BufferGeometry(); g.setAttribute("position", new THREE.Float32BufferAttribute(arr, 3));
      var l = new THREE.LineSegments(g, new THREE.LineBasicMaterial({ color: color, transparent: true, opacity: op, depthWrite: false, toneMapped: false }));
      l.raycast = function () {}; l.renderOrder = -1;
      gridGrp.add(l);
    };
    mk(lines.minor, TH.fg, TH.dark ? 0.07 : 0.06);
    mk(lines.major, TH.fg, TH.dark ? 0.15 : 0.13);
    mk(lines.x, TH.axis.x, 0.55);
    mk(lines.y, TH.axis.y, 0.55);
  }
  var AXES = [["x", 1, 0, 0], ["y", 0, 1, 0], ["z", 0, 0, 1]];
  var axesQuat = null; // the camera turn the axes were last drawn for: the same turn draws nothing
  function drawAxes() {
    if (axesQuat && axesQuat.equals(camera.quaternion)) return;
    axesQuat = camera.quaternion.clone();
    var q = camera.quaternion.clone().invert(), items = [];
    AXES.forEach(function (a) {
      [1, -1].forEach(function (s) {
        var v = new THREE.Vector3(a[1] * s, a[2] * s, a[3] * s).applyQuaternion(q);
        items.push({ name: a[0], s: s, x: v.x * 26, y: -v.y * 26, z: v.z });
      });
    });
    items.sort(function (a, b) { return a.z - b.z; });
    var out = "";
    items.forEach(function (it) {
      var axisColor = "var(--md-" + it.name + ")";
      if (it.s > 0) out += '<line x1="0" y1="0" x2="' + it.x.toFixed(1) + '" y2="' + it.y.toFixed(1) + '" style="stroke:' + axisColor + '" stroke-width="2"/>';
      out += '<g class="md-ax' + (it.s < 0 ? " md-ax-neg" : "") + '" data-ax="' + it.name + it.s + '"><circle cx="' + it.x.toFixed(1) + '" cy="' + it.y.toFixed(1) + '" r="' + (it.s > 0 ? 8 : 5.5) +
        '" style="fill:' + axisColor + '"/>' + (it.s > 0 ? '<text x="' + it.x.toFixed(1) + '" y="' + it.y.toFixed(1) + '" style="fill:' + TH.axisInk[it.name] + '">' + it.name.toUpperCase() + "</text>" : "") + "</g>";
    });
    axesEl.innerHTML = out;
  }
  axesEl.addEventListener("click", function (e) {
    var g = e.target.closest && e.target.closest("[data-ax]");
    if (!g) return;
    var a = g.getAttribute("data-ax"), s = a.slice(1) === "1" ? 1 : -1, d = { x: [s, 0, 0], y: [0, s, 0], z: [0, s * -0.001, s] }[a[0]];
    viewDir(new THREE.Vector3(d[0], d[1], d[2]));
  });

  // ------------------------------------------------------------------ camera and views
  function sceneBox() { return bbox ? bbox.clone() : new THREE.Box3(new THREE.Vector3(-500, -500, 0), new THREE.Vector3(500, 500, 500)); }
  /** The camera placement that frames box from direction dir. */
  function framing(box, dir) {
    var sp = box.getBoundingSphere(new THREE.Sphere()), r = Math.max(sp.radius, 1), a = viewW / viewH;
    var vf = persp.fov * DEG / 2, f = Math.min(vf, Math.atan(Math.tan(vf) * a));
    var dist = r / Math.sin(f) * 1.04;
    return { pos: sp.center.clone().addScaledVector(dir.clone().normalize(), dist), target: sp.center.clone(), h: 2 * r * 1.08 / Math.min(1, a) };
  }
  function curDir() { return camera.position.clone().sub(controls.target).normalize(); }
  function goTo(to, animate) {
    if (!camera) return;
    var from = { pos: camera.position.clone(), target: controls.target.clone(), h: camera.isOrthographicCamera ? (ortho.top - ortho.bottom) / ortho.zoom : 0 };
    if (!animate || window.matchMedia && window.matchMedia("(prefers-reduced-motion: reduce)").matches) { anim = { from: from, to: to, t0: -1e9, dur: 1 }; stepAnim(0); invalidate(); return; }
    anim = { from: from, to: to, t0: performance.now(), dur: 380 };
    invalidate();
  }
  function stepAnim(now) {
    var a = anim, t = clamp((now - a.t0) / a.dur, 0, 1), e = t < 0.5 ? 2 * t * t : 1 - Math.pow(-2 * t + 2, 2) / 2;
    var d0 = a.from.pos.clone().sub(a.from.target), d1 = a.to.pos.clone().sub(a.to.target), l0 = d0.length() || 1, l1 = d1.length() || 1;
    var q = new THREE.Quaternion().setFromUnitVectors(d0.clone().normalize(), d1.clone().normalize()), qi = new THREE.Quaternion().slerp(q, e);
    var tg = a.from.target.clone().lerp(a.to.target, e);
    var dir = d0.normalize().applyQuaternion(qi);
    controls.target.copy(tg);
    camera.position.copy(tg).addScaledVector(dir, l0 + (l1 - l0) * e);
    if (camera.isOrthographicCamera && a.to.h) {
      var hh = (a.from.h || a.to.h) + (a.to.h - (a.from.h || a.to.h)) * e;
      orthoH = hh; ortho.zoom = 1; setAspect(viewW / viewH);
    }
    camera.lookAt(tg);
    controls.update();
    need = true;
    if (t >= 1) { anim = null; sendView(); return false; }
    return true;
  }
  function viewDir(dir, box) { goTo(framing(box || sceneBox(), dir), true); }
  function setView(name) { if (!VIEWS[name] || !camera) return; nowView = T[name]; viewDir(new THREE.Vector3(VIEWS[name][0], VIEWS[name][1], VIEWS[name][2])); drawChrome(); }
  function namedView(v) { applyView(v, true); nowView = Array.isArray(v.cam) ? viewName(v) : null; drawChrome(); }
  /** The person turned the camera away from the named view. */
  function leftView() { if (!nowView) return; nowView = null; var said = barL.querySelector(".md-viewbtn > span"); if (said) said.textContent = T.view; }
  /** What is on screen as plain data (view-state.js): what a saved view, the next version's page and Hermes get. */
  function viewState() {
    var at = anim ? anim.to : { pos: camera.position, target: controls.target, h: (ortho.top - ortho.bottom) / ortho.zoom }, isOrtho = !!camera.isOrthographicCamera;
    return { cam: at.pos.toArray(), target: at.target.toArray(), ortho: isOrtho, height: isOrtho ? at.h : 0,
      section: window.modelViewState.sectionOf(sections.data()), hide: Object.keys(localHidden), ghost: Object.keys(ghosted), isolate: isolated || [], ghostOthers: ghostOthers, select: sel.slice(),
      layersOff: Object.keys(layerOff), explode: explode, display: displayMode, dims: measure.isShown() };
  }
  function layerNames() { var tags = {}; walk(parts(), null, function (p) { if (typeof p.tag === "string" && p.tag) tags[p.tag] = (tags[p.tag] || 0) + 1; }); return tags; }
  /** Shows a view: each thing it names; what it leaves out stays as it is. */
  function applyView(view, animate) {
    if (!built || !camera) return;
    var tags = layerNames(), v = window.modelViewState.onlyExisting(view, exists, function (tag) { return !!tags[tag]; });
    var asSet = function (ids) { var out = {}; (ids || []).forEach(function (id) { out[id] = 1; }); return out; };
    if (v.hide !== undefined) localHidden = asSet(v.hide);
    if (v.layersOff !== undefined) layerOff = asSet(v.layersOff);
    if (v.ghost !== undefined) ghosted = asSet(v.ghost);
    if (v.isolate !== undefined) isolated = v.isolate && v.isolate.length ? v.isolate : null;
    if (v.ghostOthers !== undefined) ghostOthers = !!v.ghostOthers;
    if (v.dims !== undefined) measure.show(v.dims !== false);
    if (v.select !== undefined) sel = v.select || [];
    if (isNum(v.explode)) { explode = clamp(v.explode, 0, 1); explodeOpen = explode > 0; }
    if (v.section !== undefined) sections.set(window.modelViewState.sections(v.section));
    if (DISPLAY_MODES.indexOf(v.display) >= 0) { clearLooks(); displayMode = v.display; }
    applyVisibility(); applyExplode(); paint(); updateShadow(); drawExplodeCard(); attachGizmo();
    var c = ev3(v.cam, NaN), t = ev3(v.target, 0);
    if (c.every(isFinite)) {
      setOrtho(!!v.ortho);
      var pos = new THREE.Vector3(c[0], c[1], c[2]), target = new THREE.Vector3(t[0], t[1], t[2]);
      goTo({ pos: pos, target: target, h: v.ortho ? ev(v.height, 0) || framing(sceneBox(), pos.clone().sub(target)).h : 0 }, animate);
    }
    drawChrome(); renderPanel(); sendView(); invalidate();
  }
  function viewIds() { return views().map(function (v) { return v.id; }); }
  /** Keeps what is on screen as one of the model's views, under this name; answers its id. */
  function saveView(name) {
    if (!editable() || !camera) return null;
    var state = viewState(), n = 1, ids = viewIds();
    while (ids.indexOf("view-" + n) >= 0) n++;
    editAside(function () { model.views = (Array.isArray(model.views) ? model.views : []).concat([window.modelViewState.toView(state, "view-" + n, String(name).slice(0, 80))]); });
    return "view-" + n;
  }
  function updateView(id) {
    var at = (model.views || []).findIndex(function (v) { return isObj(v) && v.id === id; }), state = viewState();
    if (at >= 0) editAside(function () { model.views[at] = window.modelViewState.toView(state, id, model.views[at].name || id); });
  }
  function removeView(v) {
    editAside(function () {
      model.views = model.views.filter(function (x) { return x !== v; });
      if (v.id != null && model.show === v.id) delete model.show;
    });
    kit.undoToast(T.viewGone, T.undo, undo);
  }
  function fitAll(animate) { if (camera) goTo(framing(sceneBox(), curDir()), animate); }
  /** The selection's box; withCopies: its mirrored copies' too. */
  function selBox(withCopies) {
    var b = new THREE.Box3();
    sel.forEach(function (id) { objectsOf(id).slice(0, withCopies ? undefined : 1).forEach(function (o) { b.union(new THREE.Box3().setFromObject(o)); }); });
    return b.isEmpty() ? null : b;
  }
  function focusSel() { if (!camera) return; var b = selBox(true); if (!b) return fitAll(true); goTo(framing(b, curDir()), true); }
  /** Brings points of the model (a dimension's) into the middle. */
  function framePoints(points) {
    if (!camera || !points || !points.length) return;
    var box = new THREE.Box3().setFromPoints(points.map(function (p) { return new THREE.Vector3().fromArray(p); }));
    goTo(framing(box.expandByScalar(Math.max(box.getSize(new THREE.Vector3()).length() * 0.3, 1)), curDir()), true);
  }
  // What the page of the last version hands to this one's (hermes.hot): the person stays where they were when Hermes edits.
  var carried = null, carriedReady = new Promise(function (done) {
    var hot = window.hermes && window.hermes.hot;
    if (!hot) return done();
    hot.snapshot(function () { return built && camera ? pageState() : carried; });
    hot.ready(function (was) { carried = was; done(); });
    setTimeout(done, 1500); // a host that never answers
  });
  // The same is kept for the next time the page opens (hermes.storage), the camera and what is hidden for this version only.
  var KEPT_STATE = "view", MOST_KEPT = 50000, keptText = "", keepTimer = 0; // the storage holds 256 KB for the whole artifact
  function pageState() {
    return { version: C.version, view: viewState(), show: JSON.stringify(window.modelViewState.wanted(model)), tab: panel.tab(), panelHidden: panelHidden, collapsed: collapsed, opened: opened, quality: quality.choice(),
      measured: measure.taken(), measuring: measure.isOn(), cutting: sections.isOpen(), drafts: panel.drafts(), search: tree.query() };
  }
  function keepSoon() {
    var storage = window.hermes && window.hermes.storage;
    clearTimeout(keepTimer);
    if (!storage || !keptRead || !built || !camera || firstBuild || !latest) return;
    keepTimer = setTimeout(function () { keepTimer = 0; if (!camera || anim) keepSoon(); else keepNow(); }, 1500);
  }
  function keepNow() {
    clearTimeout(keepTimer); keepTimer = 0;
    var state = pageState();
    if (JSON.stringify(state).length - JSON.stringify(state.drafts).length > MOST_KEPT) state.view = null;
    var text = JSON.stringify(state);
    if (text === keptText) return;
    keptText = text;
    window.hermes.storage.set(KEPT_STATE, state).catch(function (e) { console.warn("model: the view was not kept: " + errText(e)); });
  }
  var keptState = null, keptRead = false, keptReady = new Promise(function (done) { // keptRead: until then nothing is written over it
    var storage = window.hermes && window.hermes.storage;
    if (!storage) return done();
    storage.get(KEPT_STATE).then(function (was) {
      keptState = isObj(was) ? was : null; keptRead = true;
      if (!firstBuild && keptState && !carried) lateDrafts(keptState.drafts);
      keepSoon(); done(); // what changed meanwhile was not kept yet
    }, function () { keptRead = true; keepSoon(); done(); });
    setTimeout(done, 1500);
  });
  /** The model did not wait for a slow answer: the drafts come after it, but for a part with a newer one. The view stays where the person has it. */
  function lateDrafts(drafts) {
    panel.drafts(Object.assign({}, drafts, panel.drafts()));
    renderPanel();
  }
  /** The first look at a version: as it was before it (or when this version was last open), unless it asks for a view of its
   *  own (show); else that view, the first saved view's camera, or the whole model. */
  function startView() {
    var asked = window.modelViewState.wanted(model), first = views().filter(function (v) { return Array.isArray(v.cam); })[0], was = carried || keptState;
    if (was) {
      if (was.tab) panel.tab(was.tab);
      panelHidden = !!was.panelHidden; collapsed = was.collapsed || {}; opened = was.opened || {};
      if (was.quality) quality.choice(was.quality);
      if (was.drafts) panel.drafts(was.drafts);
      if (was.search) tree.query(was.search);
    }
    if (was && was.view && (carried || was.version === C.version)) {
      applyView(was.view, false);
      (was.measured || []).forEach(measure.add);
      if (carried && was.measuring) setMeasure(true);
      if (carried && was.cutting) sections.toggle();
      if (asked && JSON.stringify(asked) !== was.show) applyView(asked, true);
      return;
    }
    goTo(framing(sceneBox(), new THREE.Vector3(VIEWS.iso[0], VIEWS.iso[1], VIEWS.iso[2])), false);
    if (asked) applyView(asked, false);
    else if (first) applyView({ cam: first.cam, target: first.target, ortho: first.ortho, height: first.height }, false);
  }
  /** Perspective <-> orthographic, keeping what is framed at the target's distance. */
  function setOrtho(on) {
    if (!camera || on === !!camera.isOrthographicCamera) return;
    var d = camera.position.distanceTo(controls.target), dir = curDir();
    if (on) {
      orthoH = 2 * d * Math.tan(persp.fov * DEG / 2);
      ortho.position.copy(camera.position); ortho.quaternion.copy(camera.quaternion); ortho.zoom = 1;
      camera = ortho;
    } else {
      var vis = (ortho.top - ortho.bottom) / ortho.zoom, nd = vis / 2 / Math.tan(persp.fov * DEG / 2);
      persp.position.copy(controls.target).addScaledVector(dir, nd); persp.quaternion.copy(ortho.quaternion);
      camera = persp;
    }
    setAspect(viewW / viewH);
    controls.object = camera; tc.camera = camera;
    camera.lookAt(controls.target);
    controls.update();
    invalidate(); sendView();
  }

  // ------------------------------------------------------------------ selection, hover and the look of both
  var tinted = [], looks = new Map(); // looks: a material -> its copies {sel, hover, plain, line}, made once a build
  function setSel(ids, fromPanel) {
    sel = ids.filter(function (id, i) { return ids.indexOf(id) === i && exists(id); });
    paint(); attachGizmo();
    if (sel.length && !fromPanel) panel.tab("props");
    measure.drawCard(); // it shows the selection's size
    toReveal = fromPanel ? null : sel[0];
    drawChrome(); sendView();
    if (renderer && !contextLost) { panelDue = true; invalidate(); } else drawDuePanel();
  }
  function restoreAll() {
    tinted.forEach(function (o) { o.material = o.userData.mdOrig; delete o.userData.mdOrig; });
    tinted = [];
  }
  /** Drops the copies: the materials, the display mode or the theme they were made for are others now. */
  function clearLooks() {
    restoreAll();
    looks.forEach(function (copies) { Object.keys(copies).forEach(function (kind) { copies[kind].dispose(); }); });
    looks.clear();
  }
  /** A material as a selected, a hovered or (in wireframe and x-ray) any other mesh, or a selected part's edge line, shows
   *  it: on a copy, as the built ones are shared and exported. */
  function lookOf(m, kind) {
    var copies = looks.get(m);
    if (!copies) { copies = {}; looks.set(m, copies); }
    if (copies[kind]) return copies[kind];
    var c = copies[kind] = m.clone();
    c.clippingPlanes = sections.planes; // clone() copies the planes; the sections move the shared ones
    if (kind === "line") { if (c.color) c.color = TH.selection.clone(); if ("opacity" in c) c.opacity = 1; return c; }
    if (kind === "ghost") { c.transparent = true; c.opacity = Math.min(c.opacity, 0.12); c.depthWrite = false; return c; }
    if (displayMode === "wire") c.wireframe = true;
    if (displayMode === "xray") { c.transparent = true; c.opacity = Math.min(c.opacity, 0.25); c.depthWrite = false; }
    if (kind === "plain") return c;
    if (c.emissive) { c.emissive = TH.selection.clone(); c.emissiveIntensity = kind === "sel" ? 0.32 : 0.14; }
    else if (c.color) c.color.lerp(TH.selection, kind === "sel" ? 0.4 : 0.2);
    return c;
  }
  /** Selected parts glow faintly in the selection colour and their edges take it; a hovered one glows less; faint ones stay faint.
   *  Wireframe and x-ray show every mesh through copies of its materials. */
  function paint() {
    if (!built || !THREE || !TH.accent) return;
    restoreAll();
    var wear = function (o, kind) {
      if (o.userData.mdOrig || !o.material) return;
      o.userData.mdOrig = o.material;
      o.material = Array.isArray(o.material) ? o.material.map(function (m) { return lookOf(m, kind); }) : lookOf(o.material, kind);
      tinted.push(o);
    };
    var tint = function (id, kind) {
      objectsOf(id).forEach(function (object) {
        object.traverse(function (o) {
          if (o.isMesh) wear(o, kind);
          else if ((o.isLineSegments || o.isLine) && kind === "sel") wear(o, "line");
        });
      });
    };
    ghosts.forEach(function (object) { object.traverse(function (o) { if (o.isMesh) wear(o, "ghost"); }); });
    sel.forEach(function (id) { tint(id, "sel"); });
    if (hover && sel.indexOf(hover) < 0) tint(hover, "hover");
    ghosts.forEach(function (object) { object.traverse(function (o) { if (o.isLineSegments || o.isLine) wear(o, "ghost"); }); });
    if (displayMode !== "shaded") root.traverse(function (o) { if (o.isMesh) wear(o, "plain"); });
    redrawn();
  }

  // pointer: click to select (shift adds), hover, double-click to focus; measure clicks
  var ray = null, ndc = null, down = null, hoverRaf = 0, lastMove = null, rightFrom = null; // rightFrom: where the right button went down
  function bindPointer() {
    ray = new THREE.Raycaster(); ndc = new THREE.Vector2();
    canvas.addEventListener("contextmenu", openMenu);
    canvas.addEventListener("pointerdown", function (e) {
      rightFrom = e.button === 2 ? { x: e.clientX, y: e.clientY } : null;
      down = { x: e.clientX, y: e.clientY, b: e.button, gizmo: !!(tc && tc.enabled && tc.object && tc.axis != null) };
      if (inField(document.activeElement)) document.activeElement.blur(); // the page's keys work again
    });
    canvas.addEventListener("pointerup", function (e) {
      var d = down; down = null;
      if (!d || d.b !== 0 || d.gizmo || (tc && tc.dragging)) return;
      if (Math.abs(e.clientX - d.x) + Math.abs(e.clientY - d.y) > 5) return;
      click(e);
    });
    canvas.addEventListener("pointermove", function (e) {
      lastMove = e;
      if (e.pointerType === "touch" || e.buttons) { tipEl.hidden = true; return; }
      if (!hoverRaf) hoverRaf = requestAnimationFrame(function () { hoverRaf = 0; doHover(lastMove); });
    });
    canvas.addEventListener("pointerleave", function () { tipEl.hidden = true; measure.leave(); setHover(null); });
    canvas.addEventListener("dblclick", function (e) { var p = pick(e.clientX, e.clientY); if (p && !measure.isOn()) { setSel([p.id]); focusSel(); } });
  }
  /** The ray from the eye through a place in the window. */
  function rayAt(cx, cy) {
    var r = canvas.getBoundingClientRect();
    ndc.set((cx - r.left) / r.width * 2 - 1, -(cy - r.top) / r.height * 2 + 1);
    ray.setFromCamera(ndc, camera);
    return ray.ray;
  }
  function pick(cx, cy) {
    if (!root || !ray) return null;
    placeAll(); rayAt(cx, cy);
    // what a section cut away cannot be picked, its cut faces can; what is faint lets the pointer through
    var hit = window.modelPicking.pick(root, ray, sections.any() ? sections.planes : null, function (o) { return o.userData.edges || o.userData.mdGhost; });
    var owner = hit && ownerOf(hit.object);
    return owner ? { id: owner.id, element: owner.element, hit: hit } : null;
  }
  /** What a click there selects: the part; once it (or an element of it) is selected, the element under the pointer. */
  function targetOf(p) {
    var within = sel.some(function (id) { return id === p.id || id.indexOf(p.id + "/") === 0; });
    return p.element && within ? p.element : p.id;
  }
  function doHover(e) {
    if (!e || (tc && tc.dragging) || interacting || !treesReady) return;
    if (measure.isOn()) { tipEl.hidden = true; setHover(null); return measure.hover(e.clientX, e.clientY); }
    var p = pick(e.clientX, e.clientY), id = p ? targetOf(p) : null;
    viewEl.classList.toggle("is-hover", !!id);
    tipEl.hidden = !id;
    if (id) {
      var r = viewEl.getBoundingClientRect();
      tipEl.textContent = nameOf(id);
      tipEl.style.left = (e.clientX - r.left) + "px"; tipEl.style.top = (e.clientY - r.top) + "px";
    }
    setHover(id);
  }
  /** A hovered part glows, unless one whole picture takes long: then its name alone says it. */
  function setHover(id) { if (id === hover || (id && quality.restMs() > HOVER_MS)) return; hover = id; paint(); }
  var HOVER_MS = 100;
  function click(e) {
    if (measure.isOn()) return measure.click(e.clientX, e.clientY);
    var p = pick(e.clientX, e.clientY), add = e.shiftKey || e.ctrlKey || e.metaKey;
    if (sections.picksFace()) { if (p && !p.hit.cut) cutOnFace(p.hit); return; }
    if (!p) { if (!add && sel.length) setSel([]); return; }
    var id = targetOf(p);
    if (add) setSel(sel.indexOf(id) >= 0 ? sel.filter(function (x) { return x !== id; }) : sel.concat([id]));
    else setSel([id]);
  }

  // ------------------------------------------------------------------ the gizmo: move / rotate / scale, written back in the part's parent frame
  function applySnap() {
    if (!tc) return;
    tc.setTranslationSnap(snap.on ? snap.move : null);
    tc.setRotationSnap(snap.on ? snap.rot * DEG : null);
    tc.setScaleSnap(snap.on ? 0.05 : null);
  }
  function setGizmo(mode) { gizmoMode = mode; if (mode) lastMode = mode; if (measure.isOn()) measure.set(false); attachGizmo(); drawChrome(); }
  function orderOf(id) { var o = built && built.byId[id]; return o && o.rotation && o.rotation.order || "ZYX"; } // rot: X then Y then Z about fixed axes
  function localOf(part, order) {
    var at = ev3(part.at, 0), r = ev3(part.rot, 0), s = scl3(part.scale);
    return new THREE.Matrix4().compose(new THREE.Vector3(at[0], at[1], at[2]),
      new THREE.Quaternion().setFromEuler(new THREE.Euler(r[0] * DEG, r[1] * DEG, r[2] * DEG, order)), new THREE.Vector3(s[0], s[1], s[2]));
  }
  function parentWorld(id) {
    var f = find(id), po = f && f.parent && built && built.byId[f.parent.id];
    var o = po || root;
    o.updateWorldMatrix(true, false);
    return o.matrixWorld.clone();
  }
  function partWorld(id) { var f = find(id); return parentWorld(id).multiply(localOf(f.part, orderOf(id))); }
  function attachGizmo() {
    if (!tc) return;
    var ids = topSel();
    // an exploded view shows parts away from their saved places: no gizmo there
    var ok = editable() && ids.length && !measure.isOn() && gizmoMode && explode === 0 && ids.every(function (id) { var o = built && built.byId[id]; return o && visibleChain(o); });
    if (!ok) { if (tc.object) tc.detach(); invalidate(); return; }
    var s = new THREE.Vector3();
    partWorld(ids[0]).decompose(pivot.position, pivot.quaternion, s);
    pivot.scale.set(1, 1, 1);
    pivot.updateMatrixWorld(true);
    if (tc.object !== pivot) tc.attach(pivot);
    tc.setMode(gizmoMode);
    tc.setSpace(gizmoMode === "translate" ? "world" : "local");
    invalidate();
  }
  var drag = null;
  function dragStart() {
    pivot.updateMatrixWorld(true);
    drag = { inv0: pivot.matrixWorld.clone().invert(), mode: tc.mode, items: topSel().map(function (id) {
      var o = built.byId[id]; o.updateWorldMatrix(true, false);
      return { id: id, obj: o, copies: built.copies[id] || [], w0: o.matrixWorld.clone(), m0: partWorld(id), order: orderOf(id) };
    }) };
  }
  function dragDelta() { pivot.updateMatrixWorld(true); return pivot.matrixWorld.clone().multiply(drag.inv0); }
  function dragMove() {
    if (!drag) return;
    var D = dragDelta();
    drag.items.forEach(function (it) {
      var nw = D.clone().multiply(it.w0);
      it.obj.parent.updateWorldMatrix(true, false);
      nw.premultiply(it.obj.parent.matrixWorld.clone().invert()).decompose(it.obj.position, it.obj.quaternion, it.obj.scale);
      it.copies.forEach(function (copy) { copy.userData.mirrorAxes.reduce(MK.mirrorMatrix, nw).decompose(copy.position, copy.quaternion, copy.scale); });
    });
    moved();
  }
  function dragEnd(joins) {
    if (!drag) return;
    var d = drag, D = dragDelta();
    drag = null;
    var I = new THREE.Matrix4(), same = D.elements.every(function (x, i) { return Math.abs(x - I.elements[i]) < 1e-7; });
    if (same) { attachGizmo(); return; }
    edit(function () {
      d.items.forEach(function (it) {
        var f = find(it.id); if (!f) return;
        var local = parentWorld(it.id).invert().multiply(D.clone().multiply(it.m0));
        var pos = new THREE.Vector3(), q = new THREE.Quaternion(), s = new THREE.Vector3();
        local.decompose(pos, q, s);
        writeAt(f.part, [pos.x, pos.y, pos.z]);
        if (d.mode === "rotate") writeRot(f.part, q, it.order);
        if (d.mode === "scale") writeScale(f.part, [s.x, s.y, s.z]);
      });
    }, joins);
  }
  /** An arrow key: the selection goes by the snap step (Shift: ten) along the model's axis nearest to that way on screen. */
  function nudge(right, up, e) {
    if (!editable() || !camera || explode || !topSel().length) return false;
    var axisOf = function (column, but) { // the axis a column of the camera's matrix is nearest to
      var way = new THREE.Vector3().setFromMatrixColumn(camera.matrixWorld, column).toArray(), best = -1;
      way.forEach(function (v, i) { if (i !== but && (best < 0 || Math.abs(v) > Math.abs(way[best]))) best = i; });
      return { index: best, sign: way[best] < 0 ? -1 : 1 };
    };
    var across = axisOf(0, -1), along = right ? across : axisOf(1, across.index), step = (snap.on ? snap.move : 1) * (e.shiftKey ? 10 : 1);
    dragStart(); drag.mode = "translate";
    pivot.position.setComponent(along.index, pivot.position.getComponent(along.index) + (right || up) * along.sign * step);
    dragMove(); dragEnd(e.repeat);
    return true;
  }
  /** A component the drag did not change keeps what it was (an expression stays an expression). */
  function writeAt(p, v) {
    var old = Array.isArray(p.at) ? p.at : [], cur = ev3(old, 0), out = [0, 1, 2].map(function (i) {
      return Math.abs(v[i] - cur[i]) < 1e-3 ? (old[i] !== undefined ? old[i] : 0) : round(v[i], 3);
    });
    if (p.at === undefined && out.every(function (x) { return x === 0; })) return;
    p.at = out;
  }
  function writeRot(p, q, order) {
    var old = Array.isArray(p.rot) ? p.rot : [], cur = ev3(old, 0);
    var q0 = new THREE.Quaternion().setFromEuler(new THREE.Euler(cur[0] * DEG, cur[1] * DEG, cur[2] * DEG, order));
    if (q0.angleTo(q) < 1e-6) return;
    var e = new THREE.Euler().setFromQuaternion(q, order), v = [e.x / DEG, e.y / DEG, e.z / DEG];
    var out = [0, 1, 2].map(function (i) { return Math.abs(v[i] - cur[i]) < 1e-3 ? (old[i] !== undefined ? old[i] : 0) : round(v[i], 3); });
    setKey(p, "rot", out.every(function (x) { return x === 0; }) ? undefined : out);
  }
  function writeScale(p, s) {
    var cur = scl3(p.scale);
    if ([0, 1, 2].every(function (i) { return Math.abs(s[i] - cur[i]) < 1e-6; })) return;
    var u = Math.abs(s[0] - s[1]) < 1e-6 && Math.abs(s[1] - s[2]) < 1e-6;
    var v = u ? round(s[0], 5) : s.map(function (x) { return round(x, 5); });
    setKey(p, "scale", v === 1 ? undefined : v);
  }

  function setKey(o, k, v) { if (v === undefined) delete o[k]; else o[k] = v; }

  // ------------------------------------------------------------------ editing commands
  function niceSize() {
    var m = bbox ? Math.max(bbox.max.x - bbox.min.x, bbox.max.y - bbox.min.y, bbox.max.z - bbox.min.z) / 4 : 500;
    var p = Math.pow(10, Math.floor(Math.log10(Math.max(m, 1)))), k = m / p;
    return (k >= 5 ? 5 : k >= 2 ? 2 : 1) * p;
  }
  function addPart(kind) {
    if (!editable()) return;
    var s = niceSize(), g;
    if (kind === "box") g = { size: [s, s, s] };
    else if (kind === "cyl") g = { r: s / 2, h: s };
    else if (kind === "sphere") g = { r: s / 2 };
    else if (kind === "cone") g = { r: s / 2, h: s };
    else if (kind === "prism") g = { n: 6, r: s / 2, h: s };
    else if (kind === "extrude") g = { profile: { rrect: [s, round(s * 0.6), round(s * 0.08)] }, depth: round(s * 0.1) };
    else g = { profile: [[0, 0], [round(s * 0.4), 0], [round(s * 0.25), round(s * 0.5)], [round(s * 0.35), s], [0, s]] };
    var x = bbox ? round(bbox.max.x + s * 0.75, 0) : 0, y = bbox ? round(bbox.min.y, 0) : 0;
    if (kind === "cyl" || kind === "cone" || kind === "prism" || kind === "sphere" || kind === "lathe") { x += s / 2; y += s / 2; }
    var at = [x, y, kind === "sphere" ? s / 2 : 0];
    var id = uid(kind), part = Object.assign({ id: id, name: T.kinds[kind] || kind, kind: kind }, g);
    if (at.some(function (v) { return v !== 0; })) part.at = at;
    edit(function () { if (!Array.isArray(model.parts)) model.parts = []; model.parts.push(part); sel = [id]; });
    pendingFit = true;
  }
  var pendingFit = false;
  function delSel() {
    var ids = topSel();
    if (!ids.length || !editable()) return;
    edit(function () {
      ids.forEach(function (id) {
        var f = find(id);
        if (!f) return;
        walk([f.part], null, function (part) { spoken[part.id] = 1; });
        f.list.splice(f.i, 1);
      });
      sel = [];
    });
  }
  function reId(p) { p.id = uid(p.id); if (p.kind === "group" && Array.isArray(p.parts)) p.parts.forEach(function (c) { if (isObj(c)) reId(c); }); }
  function dupSel() { putCopies(topSel()); }
  /** Ctrl+C keeps which parts; pasted, they are copied as they are then. One deleted since comes back as it was kept. */
  var copied = []; // [{id, part, i (its place in its list), group: the id of the group it was in, if any}]
  function copySel() {
    copied = topSel().map(function (id) { var f = find(id); return { id: id, part: clone(f.part), i: f.i, group: f.parent && f.parent.id }; });
  }
  function pasteParts() {
    putCopies(copied.filter(function (of) { return find(of.id); }).map(function (of) { return of.id; }), copied.filter(function (of) { return !find(of.id); }));
  }
  /** Puts a deleted part back where it was, under its own ids unless one is taken by now. */
  function putBackPart(of) {
    // shortcut: with its group gone too it goes to the top level at the same numbers, turn them into the world's when groups that are moved get deleted this way
    var part = clone(of.part), group = of.group != null && find(of.group), taken = allIds(), list = group && Array.isArray(group.part.parts) ? group.part.parts : model.parts;
    var clash = false;
    walk([part], null, function (p) { if (taken[p.id]) clash = true; });
    if (clash) reId(part);
    list.splice(Math.min(of.i, list.length), 0, part);
    return part.id;
  }
  function putCopies(ids, gone) {
    if (!ids.length && !(gone || []).length || !editable()) return;
    var next = [];
    edit(function () {
      if (gone) next = gone.map(putBackPart);
      ids.forEach(function (id) {
        var f = find(id); if (!f) return;
        var c = clone(f.part), o = built && built.byId[id], w = 100;
        if (o) { var b = new THREE.Box3().setFromObject(o); if (!b.isEmpty()) w = b.max.x - b.min.x; }
        reId(c);
        if (c.name) c.name = String(c.name) + " " + T.copy;
        var at = Array.isArray(c.at) ? c.at.slice() : [0, 0, 0];
        at[0] = round(ev(at[0], 0) + w * 1.2, 1);
        c.at = at;
        f.list.splice(f.i + 1, 0, c);
        next.push(c.id);
      });
      sel = next;
    });
  }
  function toggleHidden(ids) {
    var show = ids.every(isHidden);
    if (!editable()) {
      ids.forEach(function (id) { if (show) delete localHidden[id]; else localHidden[id] = 1; });
      applyVisibility(); renderPanel(); sendView(); return;
    }
    ids.forEach(function (id) { delete localHidden[id]; });
    edit(function () {
      ids.forEach(function (id) {
        var f = find(id), e = f ? null : elementOf(id);
        if (f) setKey(f.part, "hidden", show ? undefined : true);
        if (!e) return;
        var part = find(e.part).part, keys = hiddenKeys(part).filter(function (key) { return key !== e.element.key; });
        if (!show) keys.push(e.element.key);
        setKey(part, "hide", keys.length || part.kind === "ref" ? keys : undefined);
      });
    });
  }
  function hideSel() { if (sel.length) toggleHidden(sel.slice()); }

  // ------------------------------------------------------------------ sections (sections.js): the page's part of them
  var capMats = {};
  /** The materials are cut by the sections' own list of planes, which changes in place. */
  function applyClip() {
    root.traverse(function (o) {
      if (o.material) [].concat(o.material, o.userData.mdOrig || []).forEach(function (m) { m.clippingPlanes = sections.planes; });
    });
  }
  function cutOnFace(hit) {
    var matrix = hit.object.matrixWorld.clone();
    if (hit.object.isInstancedMesh && hit.instanceId != null) { var own = new THREE.Matrix4(); hit.object.getMatrixAt(hit.instanceId, own); matrix.multiply(own); }
    var corners = ["a", "b", "c"].map(function (k) { return new THREE.Vector3().fromBufferAttribute(hit.object.geometry.attributes.position, hit.face[k]).applyMatrix4(matrix); });
    var normal = corners[1].sub(corners[0]).cross(corners[2].sub(corners[0])).normalize();
    if (normal.dot(ray.ray.direction) > 0) normal.negate();
    sections.addFace(normal.toArray(), hit.point.toArray());
  }
  /** The cut looks solid: each mesh's back faces, flat and slightly darker, show through the cut (shaded display only). */
  function capMat(material) {
    if (material.transparent && material.opacity < 0.6) return null;
    var color = material.color ? material.color.getHex() : 0x999999;
    if (!capMats[color]) {
      var c = new THREE.Color(color).multiplyScalar(0.72);
      capMats[color] = new THREE.MeshBasicMaterial({ color: c, side: THREE.BackSide, clippingPlanes: sections.planes });
    }
    return capMats[color];
  }

  // ------------------------------------------------------------------ view-only looks: display mode, isolate, explode, ground shadow
  var DISPLAY_MODES = ["shaded", "wire", "xray"];
  var SHADOW_TRI_LIMIT = 200000; // triangles drawn (array copies counted)
  function triangles() { return built && built.stats && built.stats.triangles || 0; }
  function setDisplay(mode) { clearLooks(); displayMode = mode; paint(); updateShadow(); renderPanel(); sendView(); }
  function cycleDisplay() { setDisplay(DISPLAY_MODES[(DISPLAY_MODES.indexOf(displayMode) + 1) % DISPLAY_MODES.length]); }
  function lookChanged() { applyVisibility(); attachGizmo(); renderPanel(); drawChrome(); sendView(); invalidate(); }
  function isolate(ids, faint) { isolated = ids.length ? ids : null; ghostOthers = !!isolated && faint; lookChanged(); }
  function selected() { return topSel().concat(sel.filter(elementOf)); }
  function toggleIsolate() { if (isolated || sel.length) isolate(isolated ? [] : selected(), false); }
  function toggleGhostOthers() { if (isolated || sel.length) isolate(isolated && ghostOthers ? [] : isolated || selected(), true); }
  function toggleGhost() {
    var off = sel.every(function (id) { return ghosted[id]; });
    sel.forEach(function (id) { if (off) delete ghosted[id]; else ghosted[id] = 1; });
    lookChanged();
  }
  /** Hides or shows here only, not in the model; what the model itself hides is shown there. */
  function hideHere(ids) {
    if (!ids.every(isHidden)) { ids.forEach(function (id) { localHidden[id] = 1; }); return lookChanged(); }
    ids.forEach(function (id) { delete localHidden[id]; });
    if (ids.some(isHidden)) toggleHidden(ids); else lookChanged();
  }
  function toggleLayer(name) { if (layerOff[name]) delete layerOff[name]; else layerOff[name] = 1; lookChanged(); }
  function hiddenInModel() { var out = []; walk(parts(), null, function (p) { if (p.hidden || (Array.isArray(p.hide) && p.hide.length)) out.push(p); }); return out; }
  function somethingAside() { return !!(isolated || Object.keys(ghosted).length || Object.keys(localHidden).length || Object.keys(layerOff).length || hiddenInModel().length); }
  /** Everything shows again: what this page put aside, and what the model hides (one undo step). */
  function showAll() {
    isolated = null; ghostOthers = false; ghosted = {}; localHidden = {}; layerOff = {};
    var kept = hiddenInModel();
    if (kept.length && editable()) edit(function () { kept.forEach(function (p) { delete p.hidden; if (p.hide) { if (p.kind === "ref") p.hide = []; else delete p.hide; } }); });
    else lookChanged();
  }
  function idsWhere(fits) { var out = []; walk(parts(), null, function (p) { if (p.id != null && fits(p)) out.push(p.id); }); return out; }
  function selectAll() { setSel(parts().filter(isObj).map(function (p) { return p.id; }), true); }
  /** The materials in use: {name ("" for the default), paint, ids (parts, or the elements of a file with materials of its own)}. */
  var materialsOf = null, materialList = [];
  function materialUse() {
    if (!built || materialsOf === built) return materialList;
    var byName = new Map();
    var note = function (name, material, id) {
      if (!byName.has(name)) byName.set(name, { name: name, paint: material.color ? "#" + material.color.getHexString() : "", ids: [] });
      var ids = byName.get(name).ids;
      if (ids[ids.length - 1] !== id) ids.push(id);
    };
    walk(parts(), null, function (p) {
      var object = built.byId[p.id], record = records.get(p.id);
      if (!object || p.kind === "group") return;
      var named = typeof p.mat === "string" && p.mat, found = false;
      object.traverse(function (o) {
        if (!o.isMesh || (found && named)) return;
        var owner = named ? null : ownerOf(o);
        found = true;
        [].concat(o.userData.mdOrig || o.material).forEach(function (m) { note(named || (record && record.elements ? m.name : "") || "", m, owner && owner.element || p.id); });
      });
    });
    materialsOf = built;
    materialList = Array.from(byName.values()).sort(function (a, b) { return a.name.localeCompare(b.name); });
    return materialList;
  }
  function setQuality(choice) {
    quality.choice(choice);
    wholeDue = true; updateShadow(); invalidate(); drawChrome(); keepSoon(); idleWork();
  }

  // Explode: each piece moves away from the model's centre by `explode` times its own centre's distance from it. A piece is
  // a top-level part or, of a part from a file, every element with a shape of its own, however deep the file nests it.
  var exploded = null; // {built, pieces: [{object, home, away (both in its parent's own axes)}]}, measured once per build
  function pieceObjects() {
    var pieces = [];
    parts().forEach(function (p) {
      if (!isObj(p)) return;
      var elements = (records.get(String(p.id)) || {}).elements;
      objectsOf(p.id).forEach(function (part) {
        var inside = [];
        if (elements) part.traverse(function (o) { if (elements[o.userData.element] && MK.ownMeshes(o).length) inside.push(o); });
        pieces.push.apply(pieces, inside.length ? inside : [part]);
      });
    });
    return pieces;
  }
  function explodedPieces() {
    if (exploded && exploded.built === built) return exploded.pieces;
    // every piece is still at its home place
    var centre = bbox.getCenter(new THREE.Vector3()), shifts = new Map(), turn = new THREE.Matrix3();
    var pieces = pieceObjects().map(function (object) {
      var box = new THREE.Box3(), shift = new THREE.Vector3(), holder = object.parent;
      (object.userData.element == null ? [object] : MK.ownMeshes(object)).forEach(function (o) { box.expandByObject(o); });
      if (!box.isEmpty()) box.getCenter(shift).sub(centre);
      shifts.set(object, shift);
      while (holder && !shifts.has(holder)) holder = holder.parent;
      var away = shift.clone().sub(holder ? shifts.get(holder) : new THREE.Vector3()); // what holds it takes it along
      return { object: object, home: object.position.clone(), away: away.applyMatrix3(turn.setFromMatrix4(object.parent.matrixWorld).invert()) };
    });
    exploded = { built: built, pieces: pieces };
    return pieces;
  }
  function applyExplode() {
    if (!built || !bbox || (!explode && !(exploded && exploded.built === built))) return;
    explodedPieces().forEach(function (piece) { piece.object.position.copy(piece.home).addScaledVector(piece.away, explode); });
    root.updateMatrixWorld(true);
    measure.explodedTo(explode);
    moved();
  }
  /** Parts taken over from the last build go back to where an exploded view moved them from. */
  function endExploded() {
    if (exploded) exploded.pieces.forEach(function (piece) { piece.object.position.copy(piece.home); });
    exploded = null;
  }
  function drawExplodeCard() {
    explodeCard.hidden = !explodeOpen;
    if (!explodeOpen) return;
    var several = built && bbox && explodedPieces().length > 1;
    var rng = several && viewSlider({ min: 0, max: 1, step: 0.01, value: explode, "aria-label": T.explode }, function (v) { explode = v; applyExplode(); attachGizmo(); sendView(); });
    explodeCard.replaceChildren(h("span", { text: several ? T.explode : T.explodeOne }), rng || "", btn("close", T.close, toggleExplodeCard));
  }
  function toggleExplodeCard() {
    explodeOpen = !explodeOpen;
    if (!explodeOpen && explode) { explode = 0; applyExplode(); attachGizmo(); }
    drawExplodeCard(); drawChrome(); sendView();
  }

  // Ground shadow: the key light casts a soft shadow onto a ground plane that shows only shadows (shaded display only).
  function shadowTooHeavy() { return triangles() > SHADOW_TRI_LIMIT; }
  function toggleShadow() { shadowOn = !shadowOn; updateShadow(); renderPanel(); }
  function updateShadow() {
    if (!renderer || !keyLight) return;
    var on = shadowOn && quality.choice() !== "fast" && !shadowTooHeavy() && displayMode === "shaded" && !!root && !!bbox;
    if (renderer.shadowMap.enabled !== on) {
      renderer.shadowMap.enabled = on;
      if (shadowPlane) shadowPlane.material.needsUpdate = true; // its shader is built for shadows on or off
    }
    keyLight.castShadow = on;
    if (shadowPlane) shadowPlane.visible = on;
    invalidate();
    if (!on) return;
    root.traverse(function (o) { if (o.isMesh) o.castShadow = true; });
    var reach = bbox.getBoundingSphere(new THREE.Sphere()), r = Math.max(reach.radius, 1), cam = keyLight.shadow.camera;
    keyLight.target.position.copy(reach.center);
    keyLight.target.updateMatrixWorld();
    keyLight.position.copy(reach.center).addScaledVector(KEY_DIR.clone().normalize(), r * 3);
    cam.left = cam.bottom = -r * 2; cam.right = cam.top = r * 2; // room for an exploded view
    cam.near = r * 0.5; cam.far = r * 6;
    cam.updateProjectionMatrix();
    if (!shadowPlane) {
      shadowPlane = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), new THREE.ShadowMaterial({ opacity: 0.18, depthWrite: false }));
      shadowPlane.receiveShadow = true; shadowPlane.raycast = function () {};
      scene.add(shadowPlane);
    }
    shadowPlane.scale.set(r * 6, r * 6, 1);
    shadowPlane.position.set(reach.center.x, reach.center.y, Math.min(0, bbox.min.z));
  }

  // ------------------------------------------------------------------ glTF animation: the clips of a file part's glb
  var mixers = [], clipsPlaying = false, clipTime = 0, clipLength = 0, clipLastFrame = 0, clipsStarted = false;
  function reducedMotion() { return !!(window.matchMedia && window.matchMedia("(prefers-reduced-motion: reduce)").matches); }
  /** After a build: a mixer for every object carrying clips, at the time the previous build showed. */
  function setupAnimations() {
    mixers.forEach(function (m) { m.stopAllAction(); m.uncacheRoot(m.getRoot()); });
    mixers = []; clipLength = 0;
    root.traverse(function (o) {
      if (!o.animations || !o.animations.length) return;
      var mixer = new THREE.AnimationMixer(o);
      o.animations.forEach(function (clip) { mixer.clipAction(clip).play(); clipLength = Math.max(clipLength, clip.duration); });
      mixers.push(mixer);
    });
    if (!mixers.length || clipLength <= 0) { clipsPlaying = false; animCard.hidden = true; return; }
    if (!clipsStarted) { clipsStarted = true; clipsPlaying = !reducedMotion(); } // a page that asks for less motion starts paused
    clipTime = clipTime % clipLength;
    seekClips(clipTime);
    drawAnimCard();
    if (clipsPlaying) { clipLastFrame = 0; invalidate(); }
  }
  function seekClips(t) { clipTime = t; mixers.forEach(function (m) { m.setTime(t); }); }
  /** One frame of playback: the clips go on by the time since the last frame, round and round. */
  function stepClips(now) {
    var dt = clipLastFrame ? (now - clipLastFrame) / 1000 : 0;
    clipLastFrame = now;
    seekClips((clipTime + dt) % clipLength);
    var scrub = animCard.querySelector("input");
    if (scrub) scrub.setTo(clipTime);
  }
  function toggleClips() {
    clipsPlaying = !clipsPlaying;
    clipLastFrame = 0;
    drawAnimCard(); invalidate();
  }
  function drawAnimCard() {
    animCard.hidden = false;
    var play = btn(clipsPlaying ? "pause" : "play", clipsPlaying ? T.pause : T.play, toggleClips);
    var scrub = viewSlider({ min: 0, max: clipLength, step: 0.01, value: clipTime, "aria-label": T.anim }, function (v) {
      seekClips(v); moved();
      if (!clipsPlaying) return;
      clipsPlaying = false; // dragging the time pauses; only the button changes, the slider being dragged stays
      var paused = btn("play", T.play, toggleClips);
      play.replaceWith(paused); play = paused;
    });
    animCard.replaceChildren(play, h("span", { text: T.anim }), scrub);
  }

  // ------------------------------------------------------------------ what measuring and the sections (measure.js, sections.js) draw with
  function setMeasure(on) { measure.set(on); attachGizmo(); drawChrome(); invalidate(); }
  function toggleDims() { measure.show(!measure.isShown()); renderPanel(); drawChrome(); sendView(); invalidate(); }
  /** The selection's bounding box as "x \u00d7 y \u00d7 z", or "" with nothing selected. */
  function selSizeText() {
    var b = built && selBox();
    if (!b) return "";
    var items = sel.map(function (id) { var e = elementOf(id), record = records.get(e ? e.part : id); return { object: objectsOf(id)[0], elements: record && record.elements }; });
    var of = MK.sizeOf(items.filter(function (item) { return item.object; }), b);
    return sizeText(of);
  }
  function sizeText(of) { return (of.approximate ? "\u2248 " : "") + of.size.map(function (v) { return measure.lengthText(v, true); }).join(" \u00d7 ") + (measure.lengths() ? "" : " mm"); }
  /** What a part measures, one piece and all its copies (a row as MK.measureRecord's); null for a group, and for a file, whose elements have their own. */
  var pieces = new WeakMap(); // a build's record -> its amounts
  function amountsOf(id) {
    var record = built && records.get(id);
    if (!record || record.elements || record.kind === "group") return null;
    if (!pieces.has(record)) pieces.set(record, MK.measureRecord(built, record));
    return pieces.get(record);
  }
  function screenOf(v) { var p = v.clone().project(camera); return { x: (p.x + 1) / 2 * viewW, y: (1 - p.y) / 2 * viewH }; }
  function worldPerPixel(p) {
    if (camera.isOrthographicCamera) return (ortho.top - ortho.bottom) / ortho.zoom / viewH;
    var d = p.clone().sub(camera.position).dot(camera.getWorldDirection(new THREE.Vector3()));
    return 2 * Math.max(d, 1e-3) * Math.tan(persp.fov * DEG / 2) / viewH;
  }
  function fatLine(arr, color, width, onTop) {
    var g = new THREE.LineSegmentsGeometry().setPositions(arr);
    var m = new THREE.LineMaterial({ color: color, linewidth: width, transparent: true, depthTest: !onTop, worldUnits: false, toneMapped: false });
    m.resolution.set(viewW, viewH);
    lineMats.push(m);
    var l = new THREE.LineSegments2(g, m);
    l.raycast = function () {}; l.renderOrder = onTop ? 20 : 5;
    return l;
  }
  function clearGroup(g) {
    g.children.slice().forEach(function (c) {
      g.remove(c);
      if (c.geometry) c.geometry.dispose();
      if (c.material) { var i = lineMats.indexOf(c.material); if (i >= 0) lineMats.splice(i, 1); c.material.dispose(); }
    });
  }

  // ------------------------------------------------------------------ bring in a file
  var MAX_MESH = 12 * 1024 * 1024, MAX_ALL = 15 * 1024 * 1024; // the server's 12 MB a file, 16 MB a version
  var MIME = { glb: "model/gltf-binary", stl: "model/stl", obj: "model/obj", ply: "application/octet-stream", "3mf": "model/3mf" };
  var importing = window.modelImporting(T, C.files);
  var fileInput = h("input", { type: "file", accept: FILES ? FILES.EXTENSIONS.concat("ifc").map(function (ext) { return "." + ext; }).join() : "", hidden: true });
  document.body.appendChild(fileInput);
  fileInput.addEventListener("change", function () { var f = fileInput.files && fileInput.files[0]; fileInput.value = ""; if (f) importFile(f); });
  function pickFile() { if (editable()) fileInput.click(); }
  function b64(bytes) {
    var s = "";
    for (var i = 0; i < bytes.length; i += 0x8000) s += String.fromCharCode.apply(null, bytes.subarray(i, i + 0x8000));
    return btoa(s);
  }
  /** Whether a file of so many bytes still fits into the version with the ones there. */
  function fitsVersion(bytes) {
    return bytes + Object.keys(C.files).reduce(function (sum, path) { return sum + (/\.ifc$/i.test(path) ? 0 : String(C.files[path]).length * (/^meshes\//.test(path) ? 0.75 : 1)); }, 0) <= MAX_ALL;
  }
  function importFile(file) {
    if (!editable()) return;
    var ext = FILES.extOf(file.name), native = FILES.NATIVE[ext];
    if (ext === "ifc") return importIfc(file);
    if (native) return kit.toast(T.refused.native(native), 0, "error");
    if (FILES.EXTENSIONS.indexOf(ext) < 0) return kit.toast(T.badExt, 0, "error");
    if (file.size > MAX_MESH) return kit.toast(T.tooBig, 0, "error");
    busy(true);
    return file.arrayBuffer().then(function (buffer) { return MK.importMesh(file.name, new Uint8Array(buffer)); }).then(function (read) {
      if (read.kept.bytes.length > MAX_MESH) return kit.toast(T.tooBig, 0, "error");
      if (!fitsVersion(read.kept.bytes.length)) return kit.toast(T.totalTooBig, 0, "error");
      addFilePart(file.name, read.kept.ext, read.kept.bytes, read);
      if (read.outside.length) kit.toast(T.outside + read.outside.join(", "), 0);
    }).catch(function (e) { kit.toast(importing.reason(e), 0, "error"); }).then(function () { busy(false); });
  }
  /** An IFC is converted once (importing.js) and kept as GLB, in its real size and at its real height. */
  function importIfc(file) {
    var limit = window.modelIfc.LIMITS.fileBytes;
    if (file.size > limit) return kit.toast(T.refused.ifcTooBig({ megabytes: Math.ceil(file.size / 1048576) }), 0, "error");
    return file.arrayBuffer().then(function (buffer) { return importing.ifcToGlb(new Uint8Array(buffer)); }).then(function (made) {
      if (!editable()) return;
      if (!fitsVersion(made.glb.length)) return kit.toast(T.totalTooBig, 0, "error");
      addFilePart(file.name, "glb", made.glb, null);
    }).catch(function (e) { kit.toast(importing.reason(e), 0, e.code === "stopped" || e.code === "noReader" ? undefined : "error"); });
  }
  /** The .ifc files Hermes published: each becomes a GLB, saved as a version of its own; an earlier version only shows it. */
  function bringPublished() {
    var sources = Object.keys(meshRefs()).filter(function (src) { return /\.ifc$/i.test(src) && C.files[src] != null; });
    if (!sources.length) return null;
    firstShown();
    var messageHidden = msgEl.hidden;
    msgEl.hidden = true; // the import's own words are in its place
    return importing.published(sources, function (src, glb) {
      if (!fitsVersion(glb.length)) throw new Error(T.totalTooBig);
      var path = keepFile(src.slice("meshes/".length), "glb", glb);
      walk(parts(), null, function (part) { if (part.src === src) part.src = path; });
      delete C.files[src];
      if (editable()) { goneFiles.push(src); saves.changed(); }
    }).then(function () { msgEl.hidden = messageHidden; Object.keys(importing.refused).forEach(function (src) { kit.toast(importing.refused[src], 0, "error"); }); });
  }
  /** Puts a file among the model's under a name of its own, to be saved with the next change; returns its path. */
  function keepFile(name, ext, bytes) {
    var base = String(name).replace(/\.[^.]+$/, "").replace(/[^A-Za-z0-9_-]+/g, "-").replace(/^-+|-+$/g, "").slice(0, 56) || "mesh", path, n = 1;
    do { path = "meshes/" + base + (n > 1 ? "-" + n : "") + "." + ext; n++; } while (C.files[path] != null || pendingMeshes[path]);
    var url = "data:" + (MIME[ext] || "application/octet-stream") + ";base64," + b64(bytes instanceof Uint8Array ? bytes : new Uint8Array(bytes));
    C.files[path] = url; pendingMeshes[path] = url;
    return path;
  }
  /** The part of a file brought in. res: what importMesh read of it; null for an IFC, whose size and height are real. */
  function addFilePart(name, ext, bytes, res) {
    var path = keepFile(name, ext, bytes);
    // a mesh read as mm but under 5 mm across was drawn in metres: the builder suggests the unit
    var unitM = res && res.suggestUnit === "m", k = unitM ? 1000 : 1;
    var bb = normBox(res && res.bbox), ext3 = bb ? bb.getSize(new THREE.Vector3()).multiplyScalar(k) : null, s = ext3 ? Math.max(ext3.x, ext3.y, ext3.z) : 0;
    var M = bbox ? Math.max(bbox.max.x - bbox.min.x, bbox.max.y - bbox.min.y, bbox.max.z - bbox.min.z) : 0, fit = 0;
    if (s > 0) { if (M > 0) { if (s > M * 5 || s < M / 20) fit = M; } else if (s > 20000 || s < 1) fit = 1000; }
    var part = { id: uid(path.slice("meshes/".length, -ext.length - 1)), name: String(name).slice(0, 80), kind: "file", src: path };
    if (unitM) part.unit = "m";
    if (fit) { fit = round(fit, 0); part.fit = [fit, fit, fit]; }
    edit(function () { if (!Array.isArray(model.parts)) model.parts = []; model.parts.push(part); sel = [part.id]; });
    pendingPlace = { id: part.id, keepHeight: !res };
    kit.toast(T.imported + ": " + path, 0, "success");
  }
  /** An imported mesh lands on the ground at the origin (a building keeps its height): once built, its box tells the offset. */
  function placeImported() {
    var id = pendingPlace.id, keepHeight = pendingPlace.keepHeight; pendingPlace = null;
    var o = built.byId[id], f = find(id);
    if (!o || !f) return false;
    var b = new THREE.Box3().setFromObject(o);
    if (b.isEmpty()) return false;
    var c = b.getCenter(new THREE.Vector3()), at = ev3(f.part.at, 0);
    var d = [-c.x, -c.y, keepHeight ? 0 : -b.min.z];
    if (d.every(function (x) { return Math.abs(x) < 0.5; })) return false;
    f.part.at = [round(at[0] + d[0], 1), round(at[1] + d[1], 1), round(at[2] + d[2], 1)];
    pendingSel = [id]; pendingFit = true;
    saves.changed();
    buildAgain = true; // swap runs inside a build: the finishing handler builds again with the new place
    return true;
  }
  viewEl.addEventListener("dragover", function (e) {
    if (!editable() || !e.dataTransfer || Array.prototype.indexOf.call(e.dataTransfer.types || [], "Files") < 0) return;
    e.preventDefault(); dropEl.hidden = false;
  });
  viewEl.addEventListener("dragleave", function (e) { if (!viewEl.contains(e.relatedTarget)) dropEl.hidden = true; });
  viewEl.addEventListener("drop", function (e) {
    dropEl.hidden = true;
    if (!editable()) return;
    e.preventDefault();
    var f = e.dataTransfer && e.dataTransfer.files && e.dataTransfer.files[0];
    if (f) importFile(f);
  });

  // ------------------------------------------------------------------ save and preview
  // When and how a change is saved, and what makes a newer version wait: _kit/saves.js.
  /** Before the page goes, or the person goes on elsewhere in Hermes: a field left gives what was typed in it. */
  function endEdits() {
    var field = document.activeElement;
    if (field && field.matches("input, textarea")) field.blur();
    if (keepTimer) keepNow();
  }
  // The page going (_kit/saves.js ends the edit and saves it, after this): nothing is built or drawn meanwhile: the window that passes the save on shares this thread and has only a moment. A window that stays after all does it then.
  var leaving = 0;
  window.addEventListener("beforeunload", function () {
    clearTimeout(leaving);
    leaving = setTimeout(function () { leaving = 0; if (buildAgain && !building) rebuild(); invalidate(); }, 1000);
  });
  /** A field of the model with words in it that are not given yet, or null. */
  function typedField() { var field = document.activeElement, giver = field && panel.giverOf(field); return giver && giver.giveTyped && field.value !== field.defaultValue ? giver : null; }
  var trying = false; // an edit is tried out: it changes the model and nothing else
  /** What is not saved, with the words still in a field as leaving it would give them; a value that is none, or that brings
      the model a problem it did not have, is left out. The model stays as it is. */
  function unsavedTyped(whole) {
    var giver = typedField();
    if (!giver) return unsaved(whole);
    var was = JSON.parse(JSON.stringify(model)), had = (validated || validateModel()).map(function (x) { return x.path + x.msg; }), withTyped = null;
    trying = true;
    try {
      giver.giveTyped();
      if (validateModel().every(function (x) { return had.indexOf(x.path + x.msg) >= 0; })) withTyped = unsaved(whole);
    } finally { trying = false; putBack(model, was); }
    return withTyped || unsaved(whole);
  }
  /** Gives an object or a list the content of `was` again, its keys in their order: what the page holds of it stays the same objects. */
  function putBack(now, was) {
    if (Array.isArray(was)) now.length = was.length;
    else if (Object.keys(now).join() !== Object.keys(was).join()) {
      var values = Object.assign({}, now);
      Object.keys(now).forEach(function (key) { delete now[key]; });
      Object.keys(was).forEach(function (key) { now[key] = values[key]; });
    }
    Object.keys(was).forEach(function (key) {
      var both = [now[key], was[key]];
      if (both.every(Array.isArray) || both.every(isObj)) putBack(now[key], was[key]); else now[key] = was[key];
    });
  }
  var saves = window.kitSaves({ collect: unsaved, typed: unsavedTyped, status: status, conflict: T.conflict, opened: ".kit-menu, .kit-combo-pop, .dc-pop",
    canEdit: function () { return latest && !stopped && !!MK; }, busy: function () { return dragging() || !!(tc && tc.dragging); }, finish: endEdits,
    saved: function () { sendView(); storeQuantities(); previewSoon(); } });
  function save() { saves.save(); }
  function unsaved(whole) {
    var text = modelText(), files = {}, meshes = pendingRefs();
    meshes.forEach(function (path) { files[path] = pendingMeshes[path]; });
    var gone = goneFiles.slice();
    gone.forEach(function (path) { files[path] = null; });
    if (text !== savedText || meshes.length) files["model.json"] = text;
    return { files: files, base: whole, landed: function () {
      savedText = text; C.files["model.json"] = text;
      meshes.forEach(function (path) { delete pendingMeshes[path]; });
      goneFiles = goneFiles.filter(function (path) { return gone.indexOf(path) < 0; });
    } };
  }
  var previewTimer = 0;
  /** The gallery's picture of a saved change, once the changes pause: drawing it takes a frame of a big model or two. */
  function previewSoon() { clearTimeout(previewTimer); previewTimer = setTimeout(function () { if (!saves.pending()) sendPreview(); }, 2000); }
  /** The current view as a PNG without the grid, gizmo or selection, at most the GPU's largest picture on a side.
   *  The gallery's preview: transparent, no aids. The export (asShown): on the theme's canvas colour, with the
   *  dimensions and measurements and their labels drawn in. */
  function picture(width, asShown) {
    if (!renderer || !root || contextLost) return null;
    var w = Math.max(16, Math.round(width)), hh = Math.max(16, Math.round(w * viewH / viewW)), pr = renderer.getPixelRatio();
    var limit = Math.min(4096, renderer.capabilities.maxTextureSize || 4096), shrink = Math.min(1, limit / w, limit / hh);
    w = Math.max(16, Math.floor(w * shrink)); hh = Math.max(16, Math.floor(hh * shrink));
    var keepHover = hover; hover = null;
    restoreAll(); redrawn();
    // the gallery's preview shows the whole model in place, whatever is isolated or exploded here
    var viewOnly = { isolated: isolated, explode: explode, hidden: localHidden, ghosted: ghosted }, neutral = !asShown && viewOnlyChanges();
    if (neutral) { isolated = null; explode = 0; localHidden = {}; ghosted = {}; applyVisibility(); restoreAll(); applyExplode(); }
    var vis = [helpers.visible, tcHelper.visible, secGrp.visible];
    helpers.visible = !!asShown; secGrp.visible = false; tcHelper.visible = false;
    renderer.setPixelRatio(1); renderer.setSize(w, hh, false); setAspect(w / hh);
    lineMats.forEach(function (m) { m.resolution.set(w, hh); });
    updateClipRange();
    draw(false);
    var url = asShown ? withBackgroundAndLabels(w, hh) : canvas.toDataURL("image/png");
    helpers.visible = vis[0]; tcHelper.visible = vis[1]; secGrp.visible = vis[2];
    renderer.setPixelRatio(pr); renderer.setSize(viewW, viewH, false); setAspect(viewW / viewH);
    lineMats.forEach(function (m) { m.resolution.set(viewW, viewH); });
    if (neutral) { isolated = viewOnly.isolated; explode = viewOnly.explode; localHidden = viewOnly.hidden; ghosted = viewOnly.ghosted; applyVisibility(); applyExplode(); }
    hover = keepHover; paint(); render(true); restSoon();
    return url;
  }
  /** The 3D picture just drawn, on the canvas colour, with the dimension and measure labels as the page shows them. */
  function withBackgroundAndLabels(w, hh) {
    var out = document.createElement("canvas"), ctx = out.getContext("2d"), scale = w / viewW;
    out.width = w; out.height = hh;
    ctx.fillStyle = "#" + cssColor("--md-canvas", TH.bg).getHexString();
    ctx.fillRect(0, 0, w, hh);
    ctx.drawImage(canvas, 0, 0, w, hh);
    var fontSize = Math.round(11 * scale), pad = Math.round(4 * scale);
    ctx.font = "600 " + fontSize + "px " + getComputedStyle(document.body).fontFamily;
    ctx.textAlign = "center"; ctx.textBaseline = "middle";
    var ink = "#" + TH.fg.getHexString(), paper = "#" + TH.bg.getHexString(), accent = "#" + TH.accent.getHexString();
    [dimsGrp, measGrp].forEach(function (group) {
      group.children.forEach(function (o) {
        if (!o.isCSS2DObject) return;
        var at = o.position.clone().project(camera);
        if (at.z > 1 || at.z < -1) return;
        var x = (at.x + 1) / 2 * w, y = (1 - at.y) / 2 * hh, text = o.element.firstChild ? o.element.firstChild.textContent : "";
        if (!text) { ctx.fillStyle = accent; ctx.beginPath(); ctx.arc(x, y, 4.5 * scale, 0, 2 * Math.PI); ctx.fill(); return; } // a measured point
        var boxW = ctx.measureText(text).width + pad * 2, boxH = fontSize + pad * 2;
        ctx.fillStyle = paper; ctx.fillRect(x - boxW / 2, y - boxH / 2, boxW, boxH);
        ctx.fillStyle = ink; ctx.fillText(text, x, y);
      });
    });
    return out.toDataURL("image/png");
  }
  var PREVIEW_WIDTH = 640;
  function sendPreview() {
    if (!window.hermes || typeof window.hermes.preview !== "function" || !root || !renderer || contextLost) return;
    if ((quality.heavy() || triangles() > BIG_TRIANGLES) && !viewOnlyChanges()) return previewInPieces();
    var url = null;
    [PREVIEW_WIDTH, 480, 320].some(function (w) { url = picture(Math.min(w, viewW)); return url && url.length * 0.75 <= 400 * 1024; });
    keepPreview(url);
  }
  /** The preview of a model whose picture takes long, without holding up the page; what the person does stops it, and it
   *  is tried again once they pause. */
  function previewInPieces() {
    var w = Math.min(PREVIEW_WIDTH, viewW), hh = Math.max(16, Math.round(w * viewH / viewW));
    wholeRun++;
    restoreAll(); drawnStale = true;
    drawInPieces(w, hh, false, function (show) {
      renderer.setPixelRatio(1); renderer.setSize(w, hh, false);
      show();
      var url = canvas.toDataURL("image/png");
      renderer.setSize(viewW, viewH, false);
      paint(); render(true); restSoon();
      keepPreview(url);
    }, function () { paint(); previewSoon(); });
  }
  function keepPreview(url) {
    if (url && url.length * 0.75 <= 400 * 1024) Promise.resolve(window.hermes.preview(url, C.version)).catch(function () {});
  }
  /** Whether something hides or moves parts here only: the preview shows the model without it. */
  function viewOnlyChanges() { return !!(isolated || explode || Object.keys(localHidden).length || Object.keys(ghosted).length); }
  function firstPreview() {
    if (C.preview || !window.hermes || typeof window.hermes.preview !== "function") return;
    setTimeout(function () { if (editable() && latest && !anim) sendPreview(); }, 1500);
  }

  // ------------------------------------------------------------------ export
  function busy(on) {
    var b = document.querySelector(".md-busy");
    if (on && !b) document.body.appendChild(h("div", { "class": "md-busy", text: T.building }));
    if (!on && b) b.remove();
  }
  function baseName() { return kit.slug(model.title || C.title || "model"); }
  /** Exports see the model as built: no selection tint. */
  function bare(fn) {
    if (!root || !MK) { kit.toast(T.noView); return Promise.resolve(); }
    var hiddenParts = Array.from(records.values()).filter(function (r) { return r.kind !== "group" && !visibleChain(r.obj); }).length;
    if (hiddenParts) kit.toast(T.hiddenLeft(hiddenParts), 0);
    busy(true); restoreAll();
    return Promise.resolve().then(fn).catch(function (e) { kit.toast(errText(e), 0, "error"); }).then(function () { busy(false); paint(); });
  }
  function blob(data, type) { return new Blob([data], { type: type }); }
  function dataUrlBlob(url) {
    var bin = atob(url.slice(url.indexOf(",") + 1)), b = new Uint8Array(bin.length);
    for (var i = 0; i < bin.length; i++) b[i] = bin.charCodeAt(i);
    return blob(b, "image/png");
  }
  var exportList = [
    { id: "glb", label: T.expGlb, run: function () { bare(function () { return Promise.resolve(MK.exportGLB(root)).then(function (b) { kit.download(baseName() + ".glb", blob(b, "model/gltf-binary"), "model/gltf-binary"); }); }); } },
    { id: "stl", label: T.expStl, run: function () { bare(function () { kit.download(baseName() + ".stl", blob(MK.exportSTL(root), "model/stl"), "model/stl"); }); } },
    { id: "obj", label: T.expObj, run: function () { bare(function () { kit.download(baseName() + ".obj", blob(MK.exportOBJ(root), "model/obj"), "model/obj"); }); } },
    { id: "ply", label: T.expPly, run: function () { bare(function () { kit.download(baseName() + ".ply", blob(MK.exportPLY(root), "application/octet-stream"), "application/octet-stream"); }); } },
    { id: "png", label: T.expPng, run: function () { if (!root) return kit.toast(T.noView); var u = picture(Math.min(viewW * 2, 4096), true); if (u) kit.download(baseName() + ".png", dataUrlBlob(u), "image/png"); } },
    { id: "csv", label: T.expCsv, run: exportCsv }
  ];
  function exportCsv() {
    if (!built || !MK) return kit.toast(T.noView);
    var rows = window.modelQuantities.table(MK, built), hu = L === "hu", sp = hu ? ";" : ",";
    var num = function (v, d) { if (v == null || !isFinite(v)) return ""; var s = String(round(+v, d)); return hu ? s.replace(".", ",") : s; };
    // a name that starts like a formula would run as one in a spreadsheet: a leading ' keeps it text
    var cell = function (s) { s = String(s == null ? "" : s).replace(/^(?=[=+\-@\t\r])/, "'"); return /[";,\n\r]/.test(s) ? '"' + s.replace(/"/g, '""') + '"' : s; };
    var lines = [[T.cId, T.cName, T.cKind, T.cMat, T.cTag, T.cCount, T.cX, T.cY, T.cZ, T.cVol, T.cArea, T.cTVol, T.cTArea, T.cHidden, T.cApprox].map(cell).join(sp)];
    rows.forEach(function (r) {
      var n = isNum(r.count) ? r.count : 1, sz = Array.isArray(r.size) ? r.size : [];
      var vol = isNum(r.volume) ? r.volume / 1e9 : null, area = isNum(r.area) ? r.area / 1e6 : null;
      lines.push([cell(r.id), cell(r.name), cell(r.kind === "element" ? T.element : T.kinds[r.kind] || r.kind), cell(r.mat), cell(r.tag), num(n, 0), num(sz[0], 1), num(sz[1], 1), num(sz[2], 1),
        num(vol, 6), num(area, 4), num(vol == null ? null : vol * n, 6), num(area == null ? null : area * n, 4), r.hidden ? T.yes : "", r.approximate ? T.yes : ""].join(sp));
    });
    kit.download(baseName() + "-takeoff.csv", blob("\ufeff" + lines.join("\r\n") + "\r\n", "text/csv;charset=utf-8"), "text/csv");
  }
  kit.exports(exportList).then(function (hosted) { exportHosted = hosted; drawChrome(); });
  // The host's Edit menu (undo and redo come back as their key press, the keys handler below; find as "hermes-edit"), its view
  // menu (viewCommands) and its shortcut list.
  window.addEventListener("hermes-edit", function (e) {
    if (!e.detail || e.detail.command !== "find") return;
    e.preventDefault(); findPart();
  });
  function findPart() { setTab("props"); tree.search(); }
  if (window.hermes && window.hermes.chrome && !C.thumb) {
    window.hermes.on("view-command", function (d) { var c = d && viewCommands().filter(function (x) { return x.id === d.id && !x.disabled; })[0]; if (c) c.onClick(); });
    window.hermes.chrome({ edit: ["undo", "redo", "find"], shortcuts: [
      { keys: "Ctrl+S", label: T.save }, { keys: "Ctrl+Z", label: T.undo }, { keys: "Ctrl+Shift+Z / Ctrl+Y", label: T.redo }, { keys: "Ctrl+F", label: T.find },
      { keys: "Ctrl+A", label: T.selectAll }, { keys: "Ctrl+C", label: T.copyPart }, { keys: "Ctrl+V", label: T.paste }, { keys: "Ctrl+D", label: T.dup }, { keys: "Delete", label: T.del },
      { keys: "\u2190 \u2191 \u2192 \u2193", label: T.nudge }, { keys: "Q", label: T.select }, { keys: "W", label: T.move }, { keys: "E", label: T.rotate }, { keys: "R", label: T.scale },
      { keys: "F", label: T.fit }, { keys: "M", label: T.measure }, { keys: "X", label: T.section }, { keys: "D", label: T.dims },
      { keys: "H", label: T.hide }, { keys: "Shift+H", label: T.showAll }, { keys: "I", label: T.isolate }, { keys: "Shift+I", label: T.ghostOthers }, { keys: "V", label: T.display },
      { keys: "P", label: T.persp + " / " + T.ortho }, { keys: "1", label: T.front }, { keys: "2", label: T.right }, { keys: "3", label: T.top }, { keys: "0", label: T.iso }
    ] }).catch(function () {});
  }

  // ------------------------------------------------------------------ Hermes: comment, ask, view context, versions
  function commentOn() {
    if (!sel.length || !window.hermes || !window.hermes.comment) return;
    var id = sel[0], name = nameOf(id);
    window.hermes.comment({ selector: "part:" + id, text: name.slice(0, 200), label: name.slice(0, 40) },
      { el: canvas, box: function () { return cornerBox(silhouette(objectsOf(id)[0])); } });
  }
  /** A part as the camera shows it: the box round its vertices on screen, in the window, and its top right point
   *  on its outline (the vertex furthest up and right, of what a section leaves); null while it is hidden, not drawn or behind the camera. Its
   *  3D box's corners lie off a part seen at an angle (V6q: its mark 60 px off a panel in the iso view). */
  var vtx = null, vm = null, im = null, end = null;
  function silhouette(o) {
    if (!o || !canvas || !camera || !THREE || !visibleChain(o)) return null;
    vtx = vtx || new THREE.Vector3(); vm = vm || new THREE.Matrix4(); im = im || new THREE.Matrix4(); end = end || new THREE.Vector3();
    var r = canvas.getBoundingClientRect(), s = { x0: Infinity, y0: Infinity, x1: -Infinity, y1: -Infinity, tx: 0, ty: 0 }, best = -Infinity;
    function take(point) {
      vtx.copy(point).project(camera);
      if (vtx.z > 1 || vtx.z < -1) return;
      var x = r.left + (vtx.x + 1) / 2 * r.width, y = r.top + (1 - vtx.y) / 2 * r.height;
      if (x < s.x0) s.x0 = x; if (x > s.x1) s.x1 = x; if (y < s.y0) s.y0 = y; if (y > s.y1) s.y1 = y;
      if (x - y > best) { best = x - y; s.tx = x; s.ty = y; }
    }
    o.updateWorldMatrix(true, true);
    o.traverse(function (m) {
      var pos = m.isMesh && visibleChain(m) && m.geometry && m.geometry.attributes.position;
      if (!pos) return;
      for (var k = 0; k < (m.isInstancedMesh ? m.count : 1); k++) { // an array's copies: each where it is drawn
        if (m.isInstancedMesh) { m.getMatrixAt(k, im); vm.multiplyMatrices(m.matrixWorld, im); } else vm.copy(m.matrixWorld);
        if (sections.planes.length) window.modelMeasuring.eachUncutEnd(m.geometry, vm.elements, sections.planes, function (p) { take(end.fromArray(p)); });
        else for (var i = 0; i < pos.count; i++) take(end.fromBufferAttribute(pos, i).applyMatrix4(vm));
      }
    });
    if (best === -Infinity || s.x1 < r.left || s.y1 < r.top || s.x0 > r.right || s.y0 > r.bottom) return null;
    return s;
  }
  /** The part's box as far as its top right point (where its pin and its thread's mark go: after that point). */
  function cornerBox(s) { return s ? { x: s.x0, y: s.ty, w: Math.max(1, s.tx - s.x0), h: Math.max(1, s.y1 - s.ty) } : null; }
  /** Ask Hermes: the host's composer about the selected parts; with nothing selected, about the whole model. */
  function askAbout() {
    var ids = sel.slice(0, 20), about = sel.length > 1 ? sel.length + " " + T.nSel : sel.length ? nameOf(sel[0]) : String(model.title || C.title || "");
    var parts = ids.map(function (id) { var f = find(id), name = nameOf(id); return id + (name && name !== id ? " \u201c" + name.slice(0, 40) + "\u201d" : "") + " " + (f ? f.part.kind : "element"); });
    window.hermes.askHere({ label: about, data: ids.length ? { file: "model.json", parts: parts } : { file: "model.json" } })
      .catch(function (err) { kit.toast(String(err && err.message || err), 0, "error"); });
  }
  // The host's comment pick on the view: the part under the click, its pin on the point of it clicked, wherever an
  // orbit, a pan or a zoom takes that point (behind the camera: not drawn). The view itself (its floor, grid, axes)
  // is no part: a click where there is none picks nothing (the view is [data-comment-off] for the bridge).
  var commentPicking = false;
  window.addEventListener("click", function (e) {
    if (!commentPicking || !canvas || e.target !== canvas || !window.hermes || !window.hermes.comment) return;
    var p = pick(e.clientX, e.clientY), f = p && find(p.id);
    if (!f) return;
    var name = label(f.part), at = p.hit && p.hit.point ? p.hit.point.clone() : null;
    e.preventDefault(); e.stopImmediatePropagation();
    window.hermes.comment({ selector: "part:" + p.id, text: name.slice(0, 200), label: name.slice(0, 40) },
      { el: canvas, box: at ? function () {
        if (!canvas.isConnected || !camera) return null;
        var q = at.clone().project(camera), r = canvas.getBoundingClientRect();
        if (q.z > 1 || q.z < -1 || sections.planes.some(function (plane) { return plane.distanceToPoint(at) < -1; })) return null; // a mm: the click was on the cut itself
        return { x: r.left + (q.x + 1) / 2 * r.width, y: r.top + (1 - q.y) / 2 * r.height, w: 0, h: 0, point: true };
      } : { x: e.clientX, y: e.clientY, w: 0, h: 0, point: true } });
  }, true);
  if (window.hermes && window.hermes.on) {
    window.hermes.on("comment-mode", function (d) { commentPicking = !!(d && d.on); });
    // A comment's anchor clicked in the host: show that part.
    window.hermes.on("flash", function (d) {
      var m = /^part:(.+)$/.exec(String(d && d.selector || ""));
      if (!m || !exists(m[1])) return;
      setSel([m[1]]); focusSel();
    });
    // A part with an open thread: its numbered mark by the part's top right on its outline, wherever the camera goes.
    if (window.hermes.locate) window.hermes.locate(function (sel) {
      var m = /^part:(.+)$/.exec(sel);
      if (m) spoken[m[1].split("/")[0]] = 1;
      return m ? { el: viewEl, box: function () { return cornerBox(silhouette(objectsOf(m[1])[0])); } } : null;
    });
    // While picking, the ring round the part a click would pick, as the camera shows it.
    if (window.hermes.hover) window.hermes.hover(function (x, y) {
      var p = commentPicking && canvas && document.elementFromPoint(x, y) === canvas ? pick(x, y) : null;
      var s = p && silhouette(objectsOf(p.id)[0]);
      return s ? { x: s.x0, y: s.y0, w: s.x1 - s.x0, h: s.y1 - s.y0 } : null;
    });
    // An earlier version is shown: the page only reads.
    window.hermes.on("versions", function (d) {
      if (!d || typeof d.latest !== "number") return;
      var shown = typeof d.shown === "number" ? d.shown : C.version;
      var was = latest;
      latest = shown === d.latest;
      if (was !== latest) { attachGizmo(); status(); drawChrome(); renderPanel(); }
    });
  }
  function sendView() {
    keepSoon();
    kit.view(function () {
      var ctx = { mode: "model", version: C.version, dirty: saves.pending(), selected: sel.slice(0, 20), selection: sel.slice(0, 5).map(function (id) {
        var f = find(id), p = f ? f.part : {}, it = { id: id, kind: f ? p.kind : "element" };
        if (!f) it.name = nameOf(id).slice(0, 60);
        if (p.name) it.name = String(p.name).slice(0, 60);
        if (p.tag) it.tag = String(p.tag).slice(0, 40);
        if (typeof p.mat === "string") it.mat = p.mat.slice(0, 40);
        var of = amountsOf(id);
        if (of) {
          var size = of.size.map(function (v) { return round(v, 2); }), area = +(of.areaTotal / 1e6).toPrecision(6), volume = of.volume == null ? undefined : +(of.volumeTotal / 1e9).toPrecision(6);
          Object.assign(it, of.count > 1 ? { count: of.count, size_of_one_mm: size, total_area_m2: area, total_volume_m3: volume } : { size_mm: size, area_m2: area, volume_m3: volume });
          if (of.approximate) it.approximate = true;
        }
        return it;
      }) };
      var off = Object.keys(layerOff);
      if (off.length) ctx.hiddenLayers = off.slice(0, 20);
      if (sections.any()) ctx.section = window.modelViewState.sectionOf(sections.data());
      if (Object.keys(live).length) ctx.paramPreview = live;
      [["measured", "distance", 1], ["measuredAngle", "angle", 1], ["measuredArea", "area", 0]].forEach(function (m) { var last = built && measure.lastOf(m[1]); if (last == null) return; ctx[m[0]] = round(last.value, m[2]); if (last.approximate) ctx.measuredApproximate = true; });
      if (isolated) { ctx.isolated = isolated.slice(0, 20); if (ghostOthers) ctx.othersFaint = true; }
      if (Object.keys(ghosted).length) ctx.faint = Object.keys(ghosted).slice(0, 20);
      if (nowView) ctx.view = nowView;
      if (camera && built) {
        var now = viewState(), hiddenIds = Object.keys(localHidden);
        ctx.camera = { cam: now.cam.map(function (x) { return round(x, 1); }), target: now.target.map(function (x) { return round(x, 1); }) };
        if (now.ortho) { ctx.camera.ortho = true; ctx.camera.height = round(now.height, 1); }
        walk(parts(), null, function (p) { if (p.hidden) hiddenIds.push(p.id); (Array.isArray(p.hide) ? p.hide : []).forEach(function (key) { hiddenIds.push(p.id + "/" + key); }); });
        if (hiddenIds.length) { ctx.hidden = hiddenIds.slice(0, 20).map(function (id) { return String(id).slice(0, 120); }); ctx.hiddenCount = hiddenIds.length; }
        if (explode) ctx.explode = round(explode, 2);
        if (displayMode !== "shaded") ctx.display = displayMode;
      }
      if (probs.length) { ctx.problems = probs.length; ctx.firstProblem = (String(probs[0].path || "") + ": " + String(probs[0].msg || "")).slice(0, 120); }
      if (!latest) ctx.readOnly = true;
      return ctx;
    });
  }

  // ------------------------------------------------------------------ keys
  function inField(t) { return t && (/^(input|textarea|select)$/i.test(t.tagName) || t.isContentEditable); }
  document.addEventListener("keydown", function (e) {
    var hostUndo = !e.isTrusted && (e.ctrlKey || e.metaKey) && /^[zy]$/i.test(e.key); // the host's Edit > Undo / Redo: the model's, wherever the focus is
    if (inField(e.target) && !hostUndo) return;
    var k = e.key, mod = e.ctrlKey || e.metaKey, lk = k.length === 1 ? k.toLowerCase() : k;
    if (mod && lk === "s") { e.preventDefault(); save(); return; }
    if (mod && lk === "z") { e.preventDefault(); if (e.shiftKey) redo(); else undo(); return; }
    if (mod && lk === "y") { e.preventDefault(); redo(); return; }
    if (mod && lk === "d") { e.preventDefault(); dupSel(); return; }
    if (mod && lk === "f") { e.preventDefault(); findPart(); return; }
    if (mod && lk === "a") { e.preventDefault(); selectAll(); return; }
    if (mod && lk === "c" && sel.length && !String(window.getSelection())) { e.preventDefault(); copySel(); return; }
    if (mod && lk === "v" && copied.length) { e.preventDefault(); pasteParts(); return; }
    if (mod || e.altKey || !glOK) return;
    if (k === "Escape") {
      // Esc: the face asked for, the unfinished points, the tool, its card; then the selection
      if (sections.picksFace()) sections.stopPicking();
      else if (measure.isOn()) { measure.back(); if (!measure.isOn()) { attachGizmo(); drawChrome(); } }
      else if (sections.isOpen()) sections.close();
      else if (sel.length) setSel([]);
      return;
    }
    var arrow = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, 1], ArrowDown: [0, -1] }[k];
    if (arrow) { if (!(e.target.closest && e.target.closest("[role=tablist], [role=menu], [role=slider]")) && nudge(arrow[0], arrow[1], e)) e.preventDefault(); return; }
    if ((k === "Delete" || k === "Backspace") && sel.length) { e.preventDefault(); delSel(); return; }
    var act = {
      q: function () { setGizmo(null); }, w: function () { setGizmo("translate"); }, e: function () { setGizmo("rotate"); }, r: function () { setGizmo("scale"); },
      f: focusSel, m: function () { setMeasure(!measure.isOn()); }, x: sections.toggle, d: toggleDims, h: e.shiftKey ? showAll : hideSel,
      v: cycleDisplay, i: e.shiftKey ? toggleGhostOthers : toggleIsolate, p: toggleOrtho,
      "1": function () { setView("front"); }, "2": function () { setView("right"); }, "3": function () { setView("top"); }, "0": function () { setView("iso"); }
    }[lk];
    if (act) { e.preventDefault(); act(); }
  });

  // ------------------------------------------------------------------ narrow layout
  var narrowMq = window.matchMedia ? window.matchMedia("(max-width: 759.98px)") : null;
  function layout() {
    var was = narrow;
    narrow = !!(narrowMq && narrowMq.matches);
    app.classList.toggle("is-narrow", narrow);
    if (narrow && !was) sheetOpen = false;
    renderPanel(); drawChrome();
  }
  if (narrowMq) { if (narrowMq.addEventListener) narrowMq.addEventListener("change", layout); else if (narrowMq.addListener) narrowMq.addListener(layout); }
  // The frame going (Hermes takes it away, a reload, a new version) gets pagehide, never beforeunload when Hermes
  // removes it; what is not saved yet is saved by _kit/saves.js.
  // A page leaving for good (not into the back-forward cache) gives its GPU context back at once.
  window.addEventListener("pagehide", function (e) {
    if (e.persisted || !renderer) return;
    if (raf) { cancelAnimationFrame(raf); raf = 0; }
    var gone = renderer; renderer = null; // every draw checks it: nothing draws on a disposed renderer
    gone.dispose(); gone.forceContextLoss();
  });

  // ------------------------------------------------------------------ the page as its own files (panel.js, tree.js, sections.js, measure.js) see it
  var page = {
    T: T, words: Object.assign({}, window.kitCard.words[L], T), clamp: clamp, round: round, isNum: isNum, isObj: isObj, fmt: fmt, errText: errText, ev: ev, ev3: ev3,
    viewEl: viewEl, panelEl: panelEl, toolsEl: pillB, btn: btn, DISPLAY_MODES: DISPLAY_MODES,
    // the model
    model: function () { return model; }, parts: parts, walk: walk, find: find, label: label, allIds: allIds, elementOf: elementOf, nameOf: nameOf, records: function () { return records; }, built: function () { return built; },
    views: views, layerNames: layerNames, materialUse: materialUse, probs: function () { return probs; }, badParts: function () { return badParts; }, hiddenKeys: hiddenKeys, jsonOf: function (part) { return ser(part, ""); },
    params: function () { return { defs: P.defs || [], values: P.values || {}, problems: P.problems }; }, values: function () { return V; }, live: function () { return live; },
    // editing it
    editable: editable, keepSoon: keepSoon, edit: edit, editAside: editAside, undo: undo, previewParam: previewParam, commitParam: commitParam, putParam: putParam, keepSel: function (ids) { sel = ids; },
    sliding: function (on) { if (on !== undefined) sliding = on; return sliding; },
    // what is selected, hidden and faint
    sel: function () { return sel; }, setSel: setSel, pickId: pickId, focusSel: focusSel, itemMenu: itemMenu, selectionSize: selSizeText, sizeText: sizeText, amountsOf: amountsOf, kindOf: kindOf, idsWhere: idsWhere, isolate: isolate, hideHere: hideHere, toggleHidden: toggleHidden, toggleLayer: toggleLayer,
    isHidden: isHidden, isAside: function (id) { return !!localHidden[id]; }, isLayerOff: function (tag) { return !!layerOff[tag]; }, folds: function () { return { collapsed: collapsed, opened: opened }; },
    isFaint: function (id) { return ghosts.length > 0 && objectsOf(id).some(function (o) { return o.userData.mdGhost; }); },
    // the view
    glOK: function () { return glOK; }, display: function () { return displayMode; }, setDisplay: setDisplay, shadowOn: function () { return shadowOn && !shadowTooHeavy(); }, shadowTooHeavy: shadowTooHeavy, toggleShadow: toggleShadow, toggleDims: toggleDims,
    applyView: function (v) { namedView(v); }, saveView: saveView, updateView: updateView, removeView: removeView, framePoints: framePoints,
    closePanel: function () { togglePanel(false); }, tabShown: function () { renderPanel(); keepSoon(); }, card: function () { return panel.card; },
    // three.js and where things are on screen
    THREE: function () { return THREE; }, camera: function () { return camera; }, canvas: function () { return canvas; }, colors: function () { return TH; }, box: function () { return bbox; }, boxOf: function (id) {
      var o = built && built.byId[id], box = o && new THREE.Box3().setFromObject(o);
      return box && !box.isEmpty() ? box : null;
    },
    cutGroup: function () { return secGrp; }, dimsGroup: function () { return dimsGrp; }, measureGroup: function () { return measGrp; }, clearGroup: clearGroup, fatLine: fatLine, screenOf: screenOf, worldPerPixel: worldPerPixel, pick: pick, rayAt: rayAt,
    cutPlanes: function () { return sections.planes; }, cutsChanged: function () { redrawn(); drawChrome(); sendView(); }, cutsMoved: function () { invalidate(); sendView(); }, rest: function () { restSoon(); invalidate(); },
    measured: function () { if (panel.tab() === "views") renderPanel(); drawChrome(); invalidate(); sendView(); }
  };
  var sections = window.modelSections(page, secCard), measure = page.measure = window.modelMeasure(page, measCard), tree = window.modelTree(page), panel = window.modelPanel(page, tree);

  // ------------------------------------------------------------------ start
  refreshParams();
  collectProblems();
  layout();
  status();
  function fallback(msg) {
    glOK = false;
    msgEl.hidden = false;
    msgEl.replaceChildren(h("div", {}, [h("b", { text: (isObj(model) && model.title) || C.title || "" }), document.createTextNode(msg)]));
    panel.tab("props");
    if (narrow) sheetOpen = true;
    panelHidden = false;
    renderPanel(); drawChrome(); firstShown();
  }
  if (!MK) { fallback(T.noKit); return; }
  /** The page's turn between two long steps of its opening. */
  function pause(value) { return new Promise(function (done) { setTimeout(function () { done(value); }, 0); }); }
  loadThree().then(pause).then(function () {
    glOK = initGL();
    refreshParams();
    if (!glOK) { fallback(T.noGL); return Promise.resolve(bringPublished()).then(rebuild); }
    drawChrome(); renderPanel();
    Promise.all([carriedReady, keptReady, bringPublished(), lit]).then(rebuild);
  }, function (e) { console.warn(e); fallback(T.noLib); });

  window.__model = {
    model: function () { return model; }, built: function () { return built; }, sel: function () { return sel.slice(); }, setSel: setSel,
    text: modelText, save: save, undo: undo, redo: redo, addPart: addPart, delSel: delSel, dupSel: dupSel, setGizmo: setGizmo,
    exports: exportList, picture: picture, importFile: importFile, setView: setView, setOrtho: setOrtho, fitAll: fitAll,
    sections: sections, measuring: measure, measure: setMeasure, measurePts: function (a, b) { measure.add({ from: a, to: b }); }, panel: panel, setTab: setTab, setQuality: setQuality, showAll: showAll, updateView: updateView, viewCommands: viewCommands,
    display: setDisplay, isolate: toggleIsolate, ghostOthers: toggleGhostOthers, explode: function (k) { explodeOpen = k > 0; explode = k; drawExplodeCard(); applyExplode(); attachGizmo(); drawChrome(); },
    viewState: viewState, pinOf: function (id) { return cornerBox(silhouette(objectsOf(id)[0])); }, applyView: applyView, saveView: saveView, objectsOf: objectsOf, elementOf: elementOf, exists: exists, toggleHidden: toggleHidden,
    state: function () { return { dirty: saves.pending(), measuring: measure.isOn(), gizmo: gizmoMode, sections: sections.data(), dims: measure.isShown(), latest: latest, glOK: glOK, probs: probs, live: live, tab: panel.tab(), narrow: narrow, camera: camera && camera.type,
      display: displayMode, isolated: isolated, ghostOthers: ghostOthers, explode: explode, shadow: !!(renderer && renderer.shadowMap.enabled), clips: mixers.length, playing: clipsPlaying }; },
    quality: function () { return { step: quality.step(), restMs: Math.round(quality.restMs()), choice: quality.choice(), chunks: drawing.chunkCount(), treesReady: treesReady }; },
    three: function () { return { renderer: renderer, scene: scene, camera: camera, controls: controls, tc: tc, pivot: pivot }; },
    drag: function (fn) { dragStart(); fn(pivot); dragMove(); dragEnd(false); }, pick: pick, commitParam: commitParam, render: render, inPieces: showInPieces, pageState: pageState,
    grid: function () { return gridAt && Object.assign({}, gridAt); }
  };
})();
