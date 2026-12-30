/**
 * hermes-artifacts — desktop half. Replaces the built-in Artifacts page:
 *
 *  - a gallery at /hermes-artifacts (ROUTES_AREA): "make something new" tiles, search, sort, grid/list,
 *    cards with live previews; opening a card shows the artifact full page with versions, comments, pin,
 *    download and delete;
 *  - sends every navigation to the built-in /artifacts (sidebar row, keybind, palette) there with
 *    location.replace, without touching the sidebar, its markup or any core object;
 *  - fetches each artifact's HTML (bridge already injected, local files inlined) through its own plugin
 *    API, so it works against a remote Hermes server, and renders it as a data: URL in a SandboxedFrame
 *    (opaque origin);
 *  - is the bridge host: artifact --hello--> page --MessagePort--> artifact; ops go to ctx.rest.
 *
 * send()/ask()/comments: the message goes into the chat (gateway prompt.submit, so the artifact page
 * stays open) only with a user gesture; without one it only fills the composer draft. User activation
 * inside the frame propagates to this ancestor, so navigator.userActivation is read here and never
 * trusted from the page.
 *
 * Plain ESM, loaded uncompiled. Only @hermes/plugin-sdk, react and react/jsx-runtime resolve. A runtime
 * plugin can only use utility classes the app already ships, so layout is inline styles on theme vars.
 */

import {
  atom,
  host,
  ROUTES_AREA,
  SandboxedFrame,
  SIDEBAR_NAV_AREA,
  SIDEBAR_NAV_PREFS_AREA,
  STATUSBAR_AREAS,
  usePluginI18n,
  useValue
} from '@hermes/plugin-sdk'
import * as SDK from '@hermes/plugin-sdk'
import * as React from 'react'
import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import { Fragment, jsx, jsxs } from 'react/jsx-runtime'

const ID = 'hermes-artifacts'
// This Desktop half's version. Tests keep it equal to plugin.yaml, dashboard/manifest.json and VERSION in
// hermes_artifacts/running.py: a bump touches all four.
const PLUGIN_VERSION = '0.21.0'
const PAGE = '/hermes-artifacts'
const CORE = '/artifacts'
// The built-in view opened on purpose: the router ignores the query, the redirect does not.
const CORE_KEEP = `${CORE}?from=${'hermes-artifacts'}`
// allow-scripts must be listed: SandboxedFrame falls back to its default posture only when no token is given.
const SANDBOX = 'allow-scripts allow-forms allow-downloads'
const ASK_TIMEOUT_MS = 15 * 60 * 1000
// The version notice's first fix: Hermes re-imports a plugin in its running backend and gateway when it is
// enabled again (and when Desktop › Plugins updates it); a restart only if that does not take.
const RELOAD = {
  en: 'On the server run hermes plugins disable hermes-artifacts, then hermes plugins enable hermes-artifacts (next time, update from Desktop › Plugins).',
  hu: 'A szerveren futtasd: hermes plugins disable hermes-artifacts, majd hermes plugins enable hermes-artifacts (legközelebb a Desktop › Plugins oldalon frissíts).'
}

const STRINGS = {
  en: {
    lang: 'en',
    chat: 'Chat',
    popOut: 'Pop out chat',
    popIn: 'Chat beside the artifact',
    showChat: 'Show chat',
    chatModes: 'Where the chat shows',
    popupLabel: 'Chat with Hermes',
    makingTag: 'Being made',
    makingTab: name => (name.length > 10 ? name : `${name}…`), // the tab of Hermes clips past ~13 capitals
    makingOpen: name => `Show the ${name.toLowerCase()} being made`,
    makingArtifact: 'Artifact',
    stepGuide: name => `Reading the ${name.toLowerCase()} guide`,
    stepCheck: 'Checking',
    stepRead: 'Reading',
    stepEdit: 'Changing it',
    stepWork: 'Working',
    stepThink: 'Thinking',
    stepWrite: name => `Writing the ${name.toLowerCase()}`,
    stepPublish: 'Publishing',
    makingBand: name => `Making a new ${name.toLowerCase()}`,
    editingBand: title => `Editing ${title}`,
    saved: name => `Saved ${name}`,
    saveFailed: (name, err) => `Couldn’t save ${name}: ${err}`,
    exportFailed: 'The export didn’t come through. Try again.',
    comment: 'Comment',
    moreComment: 'More comment options',
    showComments: 'All comments',
    backToArtifact: 'Back to the artifact',
    scrollToBottom: 'Scroll to bottom',
    close: 'Close',
    expand: 'Expand',
    menuBy: type => `${type} by Hermes`,
    updatedOn: d => `Updated ${d}`,
    exportMenu: 'Export',
    downloadAs: 'Download as',
    backStep: 'Back',
    duplicate: 'Duplicate',
    duplicated: 'Duplicated',
    copyWord: 'copy',
    openChat: 'Open chat',
    rename: 'Rename',
    versions: 'Versions',
    wordsLeft: 'Your last words here were not saved: Hermes changed that part after you',
    wordsLeftCopy: 'Copy them',
    editKept: n => `A newer version has loaded. Your edit is kept as version ${n}.`,
    editKeptOpen: 'Open it',
    editMerged: 'Your edit is in, together with changes made meanwhile.',
    newerWaits: 'New version ready: it loads when you finish',
    latest: 'latest',
    versionViewing: n => `Viewing version ${n}`,
    versionLoading: n => `Loading version ${n}…`,
    versionNotShown: n => `Version ${n} isn’t shown. Go back to current to edit.`,
    versionBack: 'Back to current',
    versionRestore: 'Restore this version',
    versionRestored: n => `Version ${n} restored as the newest version`,
    versionRestoredFrom: n => `Restored from v${n}`,
    versionKept: 'Your edit, kept beside a newer version',
    versionAgain: n => `v${n} again, after your kept edit`,
    versionNoChanges: 'No changes',
    versionCreated: 'Created',
    versionChanged: list => `Changed ${list}`,
    changedPage: 'the page',
    changedTitle: 'the title',
    changedLook: 'the look',
    changedFilters: 'the filters',
    changedSources: n => `${n} sources`,
    changedFiles: n => `${n} files`,
    dsChanged: (name, theme) => theme ? `Changed ${name} (${theme})` : `Changed ${name}`,
    dsAdded: name => `Added ${name}`,
    dsDeleted: name => `Deleted ${name}`,
    dsRenamed: (from, to) => `Renamed ${from} → ${to}`,
    dsGroupDeleted: name => `Deleted group ${name}`,
    dsReadme: 'Edited README',
    dsMore: n => `${n} more`,
    fileAdded: name => `${name} added`,
    fileRemoved: name => `${name} removed`,
    fileChanged: name => `${name} changed`,
    moreFiles: n => `${n} more`,
    hidePins: 'Hide comment pins',
    showPins: 'Show comment pins',
    commentTip: 'Comment (or Alt+click on the page)',
    shortcuts: 'Keyboard shortcuts',
    shortcutsPage: 'This page',
    singleKeys: 'Single-key shortcuts',
    keyShortcuts: 'Show keyboard shortcuts',
    keyEscape: 'Close a menu or dialog, stop picking',
    keySendComment: 'Send a comment',
    keyAltClick: 'Comment on what you click',
    mp4Busy: 'Another MP4 is being exported. Try again when it is done.',
    mp4Gone: 'MP4 export stopped: the animation was closed or loaded again.',
    mp4Idle: 'MP4 export stopped: nothing happened for a minute.',
    editMenu: 'Edit',
    viewMenu: 'View',
    undo: 'Undo',
    redo: 'Redo',
    find: 'Find',
    storage: 'Storage',
    delete: 'Delete artifact',
    describeChange: 'Describe the change you want…',
    working: 'Hermes is working…',
    noChat: 'This artifact was not made in a chat. Write here and a new chat starts with it.',
    send: 'Send',
    confirmTitle: 'Send this to Hermes?',
    alsoSent: 'Also sent to Hermes',
    confirmBody: 'The artifact wants to send this message into its chat.',
    sampleTitle: 'Let this page ask the model?',
    sampleBody: 'The page wants to send its own questions to your model. Each one runs on your provider, at its cost; the page gets only the answer, no tools or web. Allowed for this artifact until you take it back in its title menu.',
    sampleRevoke: 'Stop this page’s model calls',
    exportPdf: 'PDF to print or save',
    pdfMaking: 'Making the PDF…',
    importMenu: 'Import',
    pageHistory: 'Version history',
    pdfCut: n => `The PDF holds the first ${n} sheets of this page`,
    pdfMissing: n => `Not in the PDF: ${n} pictures, videos or embedded pages that could not be read`,
    copyMarkdown: 'Copy as Markdown',
    mdCopied: 'Markdown copied',
    mdFailed: 'Couldn’t copy this page as Markdown',
    queryTitle: 'Allow this live query?',
    queryBody: 'The dashboard will run this call on your connector when it opens, refreshes or changes a filter. Only allow what you expect it to read.',
    allowQuery: 'Allow',
    queryStep: n => `Query ${n}`,
    queryTool: 'Tool',
    queryArgs: 'Arguments',
    queryPoll: 'Poll tool',
    queryPollArgs: 'Poll arguments',
    queryRules: 'Filter rules',
    queryFree: 'Filters that pass any text typed into the page',
    queryLongTitle: 'This live query can’t be allowed here',
    queryLong: 'The call is too long to show here in full, and only what you can read here can be allowed. It stays off. Ask Hermes to make the query shorter.',
    allowTitle: servers => `Hermes doesn’t let this dashboard reach ${servers}`,
    allowBody: 'Run this in a terminal, then reload the dashboard.',
    allowManual: key => `Add the server to ${key} in config.yaml, then reload the dashboard.`,
    allowManaged: 'This Hermes install is managed: ask its administrator to allow this server.',
    allowCopy: 'Copy',
    allowCopied: 'Command copied',
    allowCopyFailed: 'Couldn’t copy it from here. The line is selected: copy it by hand.',
    chatGone: 'The chat this artifact was made in is archived or deleted. Write here and a new chat starts with this artifact.',
    title: 'Artifacts',
    all: 'All',
    pinned: 'Pinned',
    openBeside: title => `Open “${title}” beside this chat`,
    cardGone: 'This artifact is no longer there',
    cardOpen: 'Open',
    chatArtifacts: 'Artifacts made in this chat',
    closeBeside: 'Close the artifact',
    makeNew: 'Make something new',
    gridView: 'Grid',
    listView: 'List',
    empty: 'No artifacts yet. Pick something to make above, or ask Hermes to publish one.',
    noMatch: 'Nothing matches.',
    loading: 'Loading…',
    loadFailed: err => `Could not load it: ${err}`,
    errStorage: 'Hermes could not write to its session store just now. Try again in a moment; if it keeps failing, restart the Hermes gateway.',
    errDraining: 'Hermes is restarting. Try again in a few seconds.',
    errOffline: 'Hermes is not reachable. Check that it is running and this app is connected to it, then try again.',
    errGeneric: 'That did not work. Try again; if it keeps failing, restart the Hermes gateway.',
    errNoChat: 'Hermes did not start a chat for this artifact. Try again.',
    popInNoChat: 'This artifact has no chat yet: write a message here and its chat starts',
    clearFilters: n => `Clear filters (${n})`,
    clearFiltersTip: 'Show every artifact again: type, date opened and pinned only are reset',
    noPreviewYet: 'Open it once to see a preview',
    openComments: n => (n === 1 ? '1 open comment' : `${n} open comments`),
    bandThrew: v => `v${v} had an error while starting`,
    bandBlank: (v, old) => (old != null ? `v${v} showed nothing (an error while starting); showing v${old}` : `v${v} showed nothing (an error while starting)`),
    bandNoLoad: (v, old) => (old != null ? `v${v} didn’t finish loading; showing v${old}` : `v${v} didn’t finish loading`),
    bandShow: v => `Show v${v}`,
    bandStalled: 'This page stopped responding',
    bandRestarting: 'Restarting the page…',
    bandStuck: 'This page still isn’t responding. Restart Hermes to recover it.',
    tryAgain: 'Try again',
    backendDown: err =>
      `The plugin backend is not reachable (${err}). Install and enable hermes-artifacts on the Hermes ` +
      'this app is connected to, then restart its gateway.',
    sessionFiles: 'Session files and images →',
    sessionFilesTip: 'The built-in view: images and files from your sessions',
    back: 'Back to Artifacts',
    reload: 'Reload',
    pin: 'Pin',
    unpin: 'Unpin',
    moreFor: n => `More options for ${n}`,
    renameTitle: 'Rename artifact',
    editDetails: 'Edit details',
    moreMenu: 'More',
    detailsTitle: 'Title',
    description: 'Description',
    tileBy: 'By Hermes Artifacts',
    tileAbout_doc: 'A doc you and Hermes write and edit together; export to Word, PDF or Markdown.',
    tileAbout_sheet: 'A spreadsheet you and Hermes edit together: formulas, several sheets, charts; export to Excel or CSV.',
    tileAbout_board: 'A whiteboard you and Hermes draw on together: flows, diagrams, brainstorms; export to PNG or SVG.',
    tileAbout_slides: 'A slide deck to present, page through and download as PDF or PowerPoint.',
    tileAbout_design: 'Artboards on a canvas: pages, screens, mockups, posters and social posts.',
    tileAbout_model: 'A 3D model you can orbit, edit and export: parametric parts and meshes from files.',
    tileAbout_dashboard: 'Charts, figures and tables of data; every number shows where it came from.',
    tileAbout_motion: 'A short animation that plays in place and exports as video.',
    tileAbout_page: 'Any web page or small tool, written as code.',
    'tileAbout_design-system': "A brand's colours, type and components that designs, decks, films and dashboards build on.",
    filterSort: 'Filter and sort',
    sortBy: 'Sort by',
    lastOpened: 'Last opened',
    lastEdited: 'Last edited',
    sortCreated: 'Created',
    sortName: 'Name',
    viewSource: 'View source',
    sourceTitle: n => `Source of “${n}”`,
    sourceCopy: 'Copy file',
    sourceCopied: 'File copied',
    sourceCopyFailed: 'Couldn’t copy it from here: select the text and copy it by hand.',
    sourceSkipped: 'Binary or too large: not shown',
    sourceLoading: 'Loading files…',
    typeF: 'Type',
    any: 'Any',
    other: 'Other',
    dateOpened: 'Date opened',
    anyTime: 'Any time',
    today: 'Today',
    yesterday: 'Yesterday',
    past7: 'Past 7 days',
    past30: 'Past 30 days',
    pinnedF: 'Pinned',
    newMenu: 'New',
    chatNew: 'Chat',
    folder: 'Folder',
    newFolder: 'Folder name, then Enter',
    moveTo: 'Move to',
    folderSearch: 'Search or create a folder',
    createFolder: n => `Create “${n}”`,
    noFolder: 'No folder',
    folderMore: n => `Rename or delete “${n}”`,
    folderRename: 'New name, then Enter',
    folderTooLong: n => `A folder name is at most ${n} characters`,
    tooLong: n => `Too long by ${n} ${n === 1 ? 'character' : 'characters'}`,
    folderDelete: 'Delete folder',
    folderDelConfirm: 'Delete the folder?',
    folderDelConfirmSub: n => (n === 1 ? 'The artifact in it moves to No folder' : `The ${n} artifacts in it move to No folder`),
    folderDeleted: n => `Folder “${n}” deleted`,
    searchNote: (n, all, q) => `${n} of ${all} match “${q}”`,
    clearSearch: 'Clear search',
    movedTo: n => `Moved to ${n}`,
    movedOut: 'Moved out of its folder',
    copyLink: 'Copy link',
    linkCopied: 'Link copied',
    searchArtifacts: 'Search artifacts…',
    dsChoice: 'Design system',
    dsNone: 'None',
    dsYourDefault: 'Your default',
    dsManage: 'Manage design systems',
    dsNewFirst: 'Make a new design system first',
    dsMake: 'Make default design system',
    dsUnset: 'Remove as default',
    dsDefault: 'Default',
    dsDefaultTitle: 'New designs, decks, films and dashboards build on this system',
    dsOn: n => `Designs, decks, films and dashboards now build on ${n}`,
    dsOff: 'No default design system now',
    delConfirm: 'Move to the trash?',
    delConfirmSub: 'Restorable in Trash for 30 days',
    trashChip: n => `Trash ${n}`,
    trashNote: n => `Deleted artifacts wait here ${n} days, then go for good.`,
    versionRestart: (loaded, disk) =>
      `The Hermes server still runs hermes-artifacts ${loaded}; ${disk} is installed. ${RELOAD.en} Still shown? Restart Hermes there.`,
    versionRestartGateway: (loaded, disk) =>
      `The Hermes gateway on the server still runs hermes-artifacts ${loaded}; ${disk} is installed. ${RELOAD.en} Still shown? Run hermes gateway restart.`,
    versionRestartServe: (loaded, disk) =>
      `The Hermes backend this Desktop connects to (hermes serve / dashboard) still runs hermes-artifacts ${loaded}; ${disk} is installed. ${RELOAD.en} Still shown? Restart that process: hermes gateway restart alone doesn’t.`,
    versionRestartWorker: (loaded, disk, role) =>
      `A Hermes ${role} process on the server still runs hermes-artifacts ${loaded}; ${disk} is installed. ${RELOAD.en} Still shown? Restart Hermes there.`,
    versionRestartCompute: (loaded, disk) =>
      `The Hermes compute host (dashboard.turn_isolation) on the server still runs hermes-artifacts ${loaded}; ${disk} is installed. It loads plugins only when it starts: restart Hermes there.`,
    versionRestartCli: (loaded, disk) =>
      `A hermes command left running on the server still runs hermes-artifacts ${loaded}; ${disk} is installed. Close it and start it again.`,
    versionRestartMany: (n, loaded, disk) =>
      `${n} Hermes processes on the server still run older hermes-artifacts code (${loaded}); ${disk} is installed. ${RELOAD.en} Still shown? Restart Hermes there: hermes serve / dashboard and the gateway.`,
    versionServerOlder: (server, mine) =>
      `The Hermes server has hermes-artifacts ${server}; this Desktop has ${mine}. Update it from Desktop › Plugins, which also loads it into the running server (or on the server: hermes plugins update hermes-artifacts, then this line says what to do).`,
    versionDesktopOlder: (mine, server) =>
      `This Desktop has hermes-artifacts ${mine}; the Hermes server runs ${server}. Update the plugin’s Desktop half on this computer to ${server}, then restart Hermes Desktop.`,
    versionHide: 'Hide until Hermes Desktop starts again',
    deletedAgo: s => `Deleted ${s}`,
    daysLeft: n => (n <= 0 ? 'Goes today' : n === 1 ? '1 day left' : `${n} days left`),
    restore: 'Restore',
    restoreTip: n => `Bring ${n} back to the gallery`,
    deleteFailed: (n, why) => `Could not delete ${n}: ${why}`,
    restored: n => `Restored ${n}`,
    deleteForeverTip: n => `Delete ${n} for good`,
    foreverConfirm: 'Delete forever?',
    foreverConfirmSub: 'This can’t be undone.',
    deletedForever: n => `Deleted ${n} for good`,
    comments: 'Comments',
    addComment: 'Comment',
    pickHint: 'Click what you want to comment on · Esc to cancel',
    pickShort: 'Click a part · Esc',
    pointHint: 'Click what your request is about · Esc to cancel',
    askHermes: 'Ask Hermes',
    askDrag: 'Drag to move',
    askChange: 'Describe a change',
    askAbout: 'Ask about this',
    askPoint: 'Point at something',
    askTargetOff: 'Not about this part',
    askSend: 'Send',
    askStop: 'Stop',
    askEarlier: 'Earlier requests',
    askClear: 'Clear the list',
    askQueued: 'Waiting for Hermes to finish what it is doing',
    askDone: 'Done.',
    askStopped: 'Stopped.',
    askFailed: 'Hermes could not finish this.',
    askUndone: 'Undone.',
    askLeft: names => `Still there, delete it yourself if you do not need it: ${names}`,
    askNothing: 'This request changed nothing here.',
    askChanged: 'Something changed here since. Its earlier states are in the version history.',
    askButton: 'Show the Ask Hermes button',
    cancel: 'Cancel',
    discard: 'Discard',
    save: 'Save',
    sendToHermes: 'Send to Hermes',
    sent: 'Sent to the chat',
    drafted: 'Put in the chat composer',
    notDelivered: 'Saved. Open a chat to send it.',
    sendUnsure: 'Hermes did not confirm the message. Look in its chat before you send it again.',
    reply: 'Reply',
    show: 'Show',
    showInPage: 'Show it in the page',
    placeGone: 'Its place is gone in this version',
    resolve: 'Resolve',
    reopen: 'Reopen',
    fOpen: 'Open',
    fResolved: 'Resolved',
    fAll: 'All',
    react: 'Add reaction',
    commentActions: 'Comment actions',
    editComment: 'Edit',
    deleteThread: 'Delete thread',
    deleteThreadConfirm: 'Delete this comment thread?',
    deleteThreadSub: 'The thread and all its replies will be deleted.',
    noComments: 'No comments yet. Comment on a part of the page and send it to Hermes to change it.',
    noOpenComments: 'No open comments.',
    noResolvedComments: 'No resolved comments.',
    you: 'You',
    selectedPart: 'Selected part',
    hermes: 'Hermes',
    type_page: 'Page',
    type_dashboard: 'Dashboard',
    type_slides: 'Slides',
    type_doc: 'Doc',
    type_sheet: 'Sheet',
    type_board: 'Whiteboard',
    type_design: 'Design',
    type_model: '3D model',
    type_motion: 'Motion',
    'type_design-system': 'Design system',
    tile_page: 'Make your own',
    tile_dashboard: 'Dashboard',
    tile_slides: 'Slides',
    tile_doc: 'Docs',
    tile_sheet: 'Sheets',
    tile_board: 'Whiteboard',
    tile_design: 'Design',
    tile_model: '3D',
    tile_motion: 'Motion',
    'tile_design-system': 'Design system',
    prompt_design: 'Make a design artifact (type design) of: ',
    prompt_model: 'Make a 3D model artifact (type model) of: ',
    prompt_motion: 'Make a motion artifact (type motion), an animation of: ',
    'prompt_design-system': 'Make a design system artifact (type design-system) for: ',
    prompt_page: 'Make an artifact (a web page, type page) for: ',
    prompt_dashboard: 'Make a dashboard artifact (type dashboard) of: ',
    prompt_slides: 'Make a slide deck artifact (type slides) about: ',
    prompt_doc: 'Write a doc artifact (type doc): ',
    prompt_sheet: 'Make a sheet artifact (type sheet): ',
    prompt_board: 'Make a whiteboard artifact (type board) of: ',
    askHereMsg: (art, target, data, text) => ({ text: `In "${art.title}"${target ? ` (${target.label})` : ''}: ${text}`, ref: REF.askHere(art, target, data) }),
    commentMsg: (title, aid, cid, where, text) => ({ text: `Comment on "${title}"${where ? ` (${where})` : ''}: ${text}`, ref: REF.comment(aid, cid, null, where) }),
    askMsg: (title, aid, rid, text) => ({ text: `"${title}" asks: ${text}`, ref: REF.ask(aid, rid) }),
    sendMsg: (title, aid, text, page) => ({ text, ref: REF.send(aid, title, page) }),
    docAskMsg: (title, aid, a, rid) => ({ text: `@Hermes in "${title}": ${a.text}`, ref: REF.docAsk(aid, a, rid) }),
    docCommentMsg: (title, aid, cid, anchor, text) => ({ text: `Comment on "${title}"${REF.quote(anchor?.text)}: ${text}`, ref: REF.comment(aid, cid, anchor, anchor?.text) }),
    docConvertMsg: (title, aid, a) => ({ text: `Make a ${a.target === 'design' ? 'design' : 'slide deck'} from the doc "${title}"`, ref: REF.convert(aid, a) }),
    docEditMsg: (title, aid, a, rid) => ({ text: `Edit in "${title}"${REF.quote(a.selection)}: ${a.text}`, ref: REF.docEdit(aid, a, rid) }),
    sheetAskMsg: (title, aid, a, rid) => ({ text: `About "${title}"${a.range ? ` (${a.range})` : ''}: ${a.text}`, ref: REF.liveAsk('sheet', aid, a, rid) }),
    boardAskMsg: (title, aid, a, rid) => ({ text: `About "${title}": ${a.text}`, ref: REF.liveAsk('board', aid, a, rid) }),
    boardCommentMsg: (title, aid, cid, anchor, text) => ({ text: `Comment on "${title}"${anchor?.label ? ` (${String(anchor.label).slice(0, 120)})` : ''}: ${text}`, ref: REF.comment(aid, cid, anchor, anchor?.label) }),
    sheetCommentMsg: (title, aid, cid, anchor, text) => ({ text: `Comment on "${title}"${anchor?.label ? ` (${String(anchor.label).slice(0, 120)})` : ''}: ${text}`, ref: REF.comment(aid, cid, anchor, anchor?.label) })
  },
  hu: {
    lang: 'hu',
    chat: 'Chat',
    popOut: 'Chat lebegő ablakban',
    popIn: 'Chat az artifact mellett',
    showChat: 'Chat megjelenítése',
    chatModes: 'Hol látszik a chat',
    popupLabel: 'Chat a Hermesszel',
    makingTag: 'Készül',
    makingTab: name => (name.length > 10 ? name : `${name}…`),
    makingOpen: name => `A készülő ${name.toLowerCase()} megjelenítése`,
    makingArtifact: 'Artifact',
    stepGuide: name => `Útmutató olvasása: ${name.toLowerCase()}`,
    stepCheck: 'Ellenőrzés',
    stepRead: 'Olvasás',
    stepEdit: 'Módosítás',
    stepWork: 'Dolgozik',
    stepThink: 'Gondolkodik',
    stepWrite: name => `Írja: ${name.toLowerCase()}`,
    stepPublish: 'Közzététel',
    makingBand: name => `Új ${name.toLowerCase()} készül`,
    editingBand: title => `Szerkesztés: ${title}`,
    saved: name => `Mentve: ${name}`,
    saveFailed: (name, err) => `Nem sikerült menteni: ${name} (${err})`,
    exportFailed: 'Az exportálás nem sikerült. Próbáld újra.',
    comment: 'Megjegyzés',
    moreComment: 'További megjegyzés-lehetőségek',
    showComments: 'Összes megjegyzés',
    backToArtifact: 'Vissza az artifacthoz',
    scrollToBottom: 'Görgetés az aljára',
    close: 'Bezárás',
    expand: 'Kinagyítás',
    menuBy: type => `${type} · Hermes készítette`,
    updatedOn: d => `Frissítve: ${d}`,
    exportMenu: 'Exportálás',
    downloadAs: 'Letöltés mint',
    backStep: 'Vissza',
    duplicate: 'Duplikálás',
    duplicated: 'Duplikálva',
    copyWord: 'másolat',
    openChat: 'Chat megnyitása',
    rename: 'Átnevezés',
    versions: 'Verziók',
    wordsLeft: 'Az utolsó itt beírt szavaid nem mentődtek: Hermes azóta módosította ezt a részt',
    wordsLeftCopy: 'Másolás',
    editKept: n => `Újabb verzió töltődött be. A szerkesztésed megmaradt a ${n}. verzióban.`,
    editKeptOpen: 'Megnyitás',
    editMerged: 'A szerkesztésed bekerült, a közben készült módosításokkal együtt.',
    newerWaits: 'Új verzió kész: betölt, amint befejezted',
    latest: 'legújabb',
    versionViewing: n => `A ${n}. verzió látszik`,
    versionLoading: n => `A ${n}. verzió betöltése…`,
    versionNotShown: n => `A ${n}. verzió nem látszik. A szerkesztéshez térj vissza a jelenlegihez.`,
    versionBack: 'Vissza a jelenlegihez',
    versionRestore: 'Ennek a verziónak a visszaállítása',
    versionRestored: n => `A ${n}. verzió visszaállítva, ez lett a legújabb`,
    versionRestoredFrom: n => `Visszaállítás: v${n}`,
    versionKept: 'A szerkesztésed egy újabb verzió mellett',
    versionAgain: n => `Ismét a v${n}, a szerkesztésed után`,
    versionNoChanges: 'Nincs változás',
    versionCreated: 'Létrehozva',
    versionChanged: list => `Módosult: ${list}`,
    changedPage: 'az oldal',
    changedTitle: 'a cím',
    changedLook: 'a megjelenés',
    changedFilters: 'a szűrők',
    changedSources: n => `${n} forrás`,
    changedFiles: n => `${n} fájl`,
    dsChanged: (name, theme) => theme ? `${name} módosítva (${theme})` : `${name} módosítva`,
    dsAdded: name => `${name} hozzáadva`,
    dsDeleted: name => `${name} törölve`,
    dsRenamed: (from, to) => `Átnevezve: ${from} → ${to}`,
    dsGroupDeleted: name => `${name} csoport törölve`,
    dsReadme: 'README szerkesztve',
    dsMore: n => `még ${n}`,
    fileAdded: name => `${name} hozzáadva`,
    fileRemoved: name => `${name} törölve`,
    fileChanged: name => `${name} módosult`,
    moreFiles: n => `még ${n}`,
    hidePins: 'Megjegyzésjelölők elrejtése',
    showPins: 'Megjegyzésjelölők mutatása',
    commentTip: 'Megjegyzés (vagy Alt+kattintás az oldalon)',
    shortcuts: 'Billentyűparancsok',
    shortcutsPage: 'Ez az oldal',
    singleKeys: 'Egybetűs gyorsbillentyűk',
    keyShortcuts: 'Billentyűparancsok mutatása',
    keyEscape: 'Menü vagy ablak bezárása, kijelölés leállítása',
    keySendComment: 'Megjegyzés elküldése',
    keyAltClick: 'Megjegyzés arra, amire kattintasz',
    mp4Busy: 'Éppen egy másik MP4 készül. Próbáld újra, ha kész.',
    mp4Gone: 'Az MP4 exportálása leállt: az animáció bezárult vagy újratöltődött.',
    mp4Idle: 'Az MP4 exportálása leállt: egy percig nem történt semmi.',
    editMenu: 'Szerkesztés',
    viewMenu: 'Nézet',
    undo: 'Visszavonás',
    redo: 'Mégis',
    find: 'Keresés',
    storage: 'Tárhely',
    delete: 'Artifact törlése',
    describeChange: 'Írd le, mit változtasson…',
    working: 'A Hermes dolgozik…',
    noChat: 'Ez az artifact nem chatben készült. Írj ide, és új chat indul vele.',
    send: 'Küldés',
    confirmTitle: 'Elküldöd ezt a Hermesnek?',
    alsoSent: 'Ez is elmegy a Hermesnek',
    confirmBody: 'Az artifact ezt az üzenetet küldené a chatjébe.',
    sampleTitle: 'Kérdezheti ez az oldal a modellt?',
    sampleBody: 'Az oldal a saját kérdéseit küldené a modellednek. Mindegyik a szolgáltatódon fut, annak díjával; az oldal csak a választ kapja, eszközt és webet nem. Ennél az artifactnál érvényes, amíg a címmenüben vissza nem vonod.',
    sampleRevoke: 'Az oldal modellhívásainak tiltása',
    exportPdf: 'PDF nyomtatáshoz vagy mentéshez',
    pdfMaking: 'Készül a PDF…',
    importMenu: 'Importálás',
    pageHistory: 'Verzióelőzmények',
    pdfCut: n => `A PDF az oldal első ${n} lapját tartalmazza`,
    pdfMissing: n => `Nincs a PDF-ben: ${n} kép, videó vagy beágyazott oldal, amelyet nem lehetett beolvasni`,
    copyMarkdown: 'Másolás Markdownként',
    mdCopied: 'Markdown kimásolva',
    mdFailed: 'Ezt az oldalt nem sikerült Markdownként kimásolni',
    queryTitle: 'Engedélyezed ezt az élő lekérdezést?',
    queryBody: 'A dashboard ezt a hívást futtatja a connectoron megnyitáskor, frissítéskor és szűrőváltáskor. Csak azt engedélyezd, amit várhatóan olvasnia kell.',
    allowQuery: 'Engedélyezés',
    queryStep: n => `Lekérdezés: ${n}`,
    queryTool: 'Eszköz',
    queryArgs: 'Argumentumok',
    queryPoll: 'Lekérdező eszköz (poll)',
    queryPollArgs: 'Poll argumentumok',
    queryRules: 'Szűrőszabályok',
    queryFree: 'Szabad szöveges szűrők: bármilyen, az oldalon beírt szöveget továbbadnak',
    queryLongTitle: 'Ez az élő lekérdezés itt nem engedélyezhető',
    queryLong: 'A hívás túl hosszú ahhoz, hogy itt teljes egészében megjelenjen, és csak azt lehet engedélyezni, amit itt el tudsz olvasni. Kikapcsolva marad. Kérd meg Hermest, hogy rövidítse le a lekérdezést.',
    allowTitle: servers => `A Hermes nem engedi elérni: ${servers}`,
    allowBody: 'Futtasd ezt egy terminálban, aztán töltsd újra a dashboardot.',
    allowManual: key => `Add hozzá a szervert a config.yaml ${key} listájához, aztán töltsd újra a dashboardot.`,
    allowManaged: 'Ezt a Hermes-telepítést rendszergazda kezeli: kérd meg, hogy engedélyezze ezt a szervert.',
    allowCopy: 'Másolás',
    allowCopied: 'Parancs kimásolva',
    allowCopyFailed: 'Innen nem sikerült kimásolni. A sor ki van jelölve: másold ki kézzel.',
    chatGone: 'A chat, amelyben ez az artifact készült, archivált vagy törölt. Írj ide, és új chat indul ezzel az artifacttal.',
    title: 'Artifacts',
    all: 'Összes',
    pinned: 'Kitűzött',
    openBeside: title => `A(z) „${title}” megnyitása a chat mellett`,
    cardGone: 'Ez az artifact már nincs meg',
    cardOpen: 'Megnyitás',
    chatArtifacts: 'Ebben a chatben készült artifactok',
    closeBeside: 'Artifact bezárása',
    makeNew: 'Készíts valami újat',
    gridView: 'Rács',
    listView: 'Lista',
    empty: 'Még nincs artifact. Válassz fent, mit készítsen, vagy kérd meg a Hermest, hogy publikáljon egyet.',
    noMatch: 'Nincs találat.',
    loading: 'Betöltés…',
    loadFailed: err => `Nem sikerült betölteni: ${err}`,
    errStorage: 'A Hermes most nem tudott írni a session-tárba. Próbáld újra kicsit később; ha továbbra sem megy, indítsd újra a Hermes gatewayt.',
    errDraining: 'A Hermes éppen újraindul. Próbáld újra pár másodperc múlva.',
    errOffline: 'A Hermes nem érhető el. Ellenőrizd, hogy fut, és hogy ez az app kapcsolódik hozzá, majd próbáld újra.',
    errGeneric: 'Ez nem sikerült. Próbáld újra; ha továbbra sem megy, indítsd újra a Hermes gatewayt.',
    errNoChat: 'A Hermes nem indított chatet ehhez az artifacthoz. Próbáld újra.',
    popInNoChat: 'Ehhez az artifacthoz még nincs chat: írj ide egy üzenetet, és elindul a chatje',
    clearFilters: n => `Szűrők törlése (${n})`,
    clearFiltersTip: 'Újra minden artifact látszik: a típus, a megnyitás ideje és a csak kitűzöttek szűrő törlődik',
    noPreviewYet: 'Nyisd meg egyszer az előnézethez',
    openComments: n => `${n} nyitott megjegyzés`,
    bandThrew: v => `A v${v} indításkor hibát jelzett`,
    bandBlank: (v, old) => (old != null ? `A v${v} üres maradt (hiba indításkor); a v${old} látszik` : `A v${v} üres maradt (hiba indításkor)`),
    bandNoLoad: (v, old) => (old != null ? `A v${v} nem töltődött be teljesen; a v${old} látszik` : `A v${v} nem töltődött be teljesen`),
    bandShow: v => `A v${v} mutatása`,
    bandStalled: 'Az oldal nem válaszol',
    bandRestarting: 'Az oldal újraindítása…',
    bandStuck: 'Az oldal még mindig nem válaszol. Indítsd újra a Hermest.',
    tryAgain: 'Újra',
    backendDown: err =>
      `A plugin backend nem érhető el (${err}). Telepítsd és engedélyezd a hermes-artifacts plugint azon a ` +
      'Hermesen, amihez az app kapcsolódik, majd indítsd újra a gatewayt.',
    sessionFiles: 'Session-fájlok és képek →',
    sessionFilesTip: 'A beépített nézet: képek és fájlok a sessionökből',
    back: 'Vissza az Artifactsra',
    reload: 'Újratöltés',
    pin: 'Kitűzés',
    unpin: 'Kitűzés levétele',
    moreFor: n => `${n}: további lehetőségek`,
    renameTitle: 'Artifact átnevezése',
    editDetails: 'Részletek szerkesztése',
    moreMenu: 'Továbbiak',
    detailsTitle: 'Cím',
    description: 'Leírás',
    tileBy: 'Hermes Artifacts',
    tileAbout_doc: 'Dokumentum, amit Hermesszel együtt írtok és szerkesztetek; Word, PDF vagy Markdown export.',
    tileAbout_sheet: 'Táblázat, amit Hermesszel együtt szerkesztetek: képletek, több munkalap, diagramok; Excel vagy CSV export.',
    tileAbout_board: 'Tábla, amire Hermesszel együtt rajzoltok: folyamatok, ábrák, ötletelés; PNG vagy SVG export.',
    tileAbout_slides: 'Diasor vetítéshez, lapozáshoz, PDF vagy PowerPoint letöltéssel.',
    tileAbout_design: 'Artboardok egy vásznon: oldalak, képernyők, látványtervek, plakátok, posztok.',
    tileAbout_model: 'Körbeforgatható, szerkeszthető, exportálható 3D modell: paraméteres elemek és fájlokból hozott hálók.',
    tileAbout_dashboard: 'Diagramok, számok és táblázatok; minden szám mutatja, honnan jön.',
    tileAbout_motion: 'Rövid animáció, ami helyben lejátszódik, és videóként exportálható.',
    tileAbout_page: 'Bármilyen weboldal vagy kis eszköz, kódként megírva.',
    'tileAbout_design-system': 'Egy márka színei, betűi és komponensei, amelyekre a designok, diasorok, filmek és dashboardok épülnek.',
    filterSort: 'Szűrés és rendezés',
    sortBy: 'Rendezés',
    lastOpened: 'Utoljára megnyitva',
    lastEdited: 'Utoljára szerkesztve',
    sortCreated: 'Létrehozva',
    sortName: 'Név',
    viewSource: 'Forrás megtekintése',
    sourceTitle: n => `„${n}” forrása`,
    sourceCopy: 'Fájl másolása',
    sourceCopied: 'Fájl kimásolva',
    sourceCopyFailed: 'Innen nem sikerült kimásolni: jelöld ki a szöveget, és másold ki kézzel.',
    sourceSkipped: 'Bináris vagy túl nagy: nem látszik',
    sourceLoading: 'Fájlok betöltése…',
    typeF: 'Típus',
    any: 'Bármi',
    other: 'Egyéb',
    dateOpened: 'Megnyitás ideje',
    anyTime: 'Bármikor',
    today: 'Ma',
    yesterday: 'Tegnap',
    past7: 'Az elmúlt 7 nap',
    past30: 'Az elmúlt 30 nap',
    pinnedF: 'Kitűzött',
    newMenu: 'Új',
    chatNew: 'Chat',
    folder: 'Mappa',
    newFolder: 'Mappa neve, aztán Enter',
    moveTo: 'Áthelyezés',
    folderSearch: 'Mappa keresése vagy létrehozása',
    createFolder: n => `„${n}” létrehozása`,
    noFolder: 'Nincs mappa',
    folderMore: n => `„${n}” átnevezése vagy törlése`,
    folderRename: 'Új név, aztán Enter',
    folderTooLong: n => `A mappa neve legfeljebb ${n} karakter`,
    tooLong: n => `${n} karakterrel túl hosszú`,
    folderDelete: 'Mappa törlése',
    folderDelConfirm: 'Törlöd a mappát?',
    folderDelConfirmSub: n => (n === 1 ? 'A benne lévő artifact a Nincs mappa alá kerül' : `A benne lévő ${n} artifact a Nincs mappa alá kerül`),
    folderDeleted: n => `A(z) „${n}” mappa törölve`,
    searchNote: (n, all, q) => `„${q}”: ${all} közül ${n} találat`,
    clearSearch: 'Keresés törlése',
    movedTo: n => `Áthelyezve ide: ${n}`,
    movedOut: 'Kivéve a mappából',
    copyLink: 'Link másolása',
    linkCopied: 'Link kimásolva',
    searchArtifacts: 'Artifactok keresése…',
    dsChoice: 'Design system',
    dsNone: 'Nincs',
    dsYourDefault: 'Alapértelmezett',
    dsManage: 'Design systemek kezelése',
    dsNewFirst: 'Előbb új design system',
    dsMake: 'Legyen az alapértelmezett design system',
    dsUnset: 'Ne legyen az alapértelmezett',
    dsDefault: 'Alapértelmezett',
    dsDefaultTitle: 'Erre épülnek az új tervek, diasorok, filmek és dashboardok',
    dsOn: n => `Az új tervek, diasorok, filmek és dashboardok mostantól erre épülnek: ${n}`,
    dsOff: 'Most nincs alapértelmezett design system',
    delConfirm: 'A kukába teszed?',
    delConfirmSub: '30 napig visszahozható a Kukából',
    trashChip: n => `Kuka ${n}`,
    trashNote: n => `A törölt artifactok ${n} napig várnak itt, utána végleg törlődnek.`,
    versionRestart: (loaded, disk) =>
      `A Hermes szerver még a hermes-artifacts ${loaded} kódját futtatja, de már ${disk} van telepítve. ${RELOAD.hu} Ha még látszik, indítsd újra ott a Hermest.`,
    versionRestartGateway: (loaded, disk) =>
      `A szerveren a Hermes gateway még a hermes-artifacts ${loaded} kódját futtatja, de már ${disk} van telepítve. ${RELOAD.hu} Ha még látszik: hermes gateway restart.`,
    versionRestartServe: (loaded, disk) =>
      `A Hermes backend, amelyhez ez a Desktop kapcsolódik (hermes serve / dashboard), még a hermes-artifacts ${loaded} kódját futtatja, de már ${disk} van telepítve. ${RELOAD.hu} Ha még látszik, ezt a folyamatot indítsd újra: a hermes gateway restart egymagában nem elég.`,
    versionRestartWorker: (loaded, disk, role) =>
      `A szerveren egy Hermes ${role} folyamat még a hermes-artifacts ${loaded} kódját futtatja, de már ${disk} van telepítve. ${RELOAD.hu} Ha még látszik, indítsd újra ott a Hermest.`,
    versionRestartCompute: (loaded, disk) =>
      `A szerveren a Hermes compute host (dashboard.turn_isolation) még a hermes-artifacts ${loaded} kódját futtatja, de már ${disk} van telepítve. Csak induláskor tölti be a pluginokat: indítsd újra ott a Hermest.`,
    versionRestartCli: (loaded, disk) =>
      `A szerveren futva hagyott hermes parancs még a hermes-artifacts ${loaded} kódját futtatja, de már ${disk} van telepítve. Zárd be, és indítsd újra.`,
    versionRestartMany: (n, loaded, disk) =>
      `A szerveren ${n} Hermes folyamat még régebbi hermes-artifacts kódot futtat (${loaded}), de már ${disk} van telepítve. ${RELOAD.hu} Ha még látszik, indítsd újra ott a Hermest: a hermes serve / dashboard folyamatot és a gatewayt.`,
    versionServerOlder: (server, mine) =>
      `A Hermes szerveren hermes-artifacts ${server} van, ebben a Desktopban ${mine}. Frissítsd a Desktop › Plugins oldalon: az a futó szerverbe is betölti (vagy a szerveren: hermes plugins update hermes-artifacts, utána ez a sor megmondja, mi a teendő).`,
    versionDesktopOlder: (mine, server) =>
      `Ebben a Desktopban hermes-artifacts ${mine} van, a Hermes szerveren ${server} fut. Frissítsd a plugin Desktop-felét ezen a gépen ${server} verzióra, aztán indítsd újra a Hermes Desktopot.`,
    versionHide: 'Elrejtés a Hermes Desktop következő indításáig',
    deletedAgo: s => `Törölve: ${s}`,
    daysLeft: n => (n <= 0 ? 'Ma törlődik' : `Még ${n} nap`),
    restore: 'Visszaállítás',
    restoreTip: n => `${n} visszakerül a galériába`,
    deleteFailed: (n, why) => `Nem sikerült törölni: ${n}. ${why}`,
    restored: n => `Visszaállítva: ${n}`,
    deleteForeverTip: n => `${n} végleges törlése`,
    foreverConfirm: 'Végleg törlöd?',
    foreverConfirmSub: 'Ez nem vonható vissza.',
    deletedForever: n => `Véglegesen törölve: ${n}`,
    comments: 'Megjegyzések',
    addComment: 'Megjegyzés',
    pickHint: 'Kattints arra, amihez megjegyzést írnál · Esc: mégse',
    pickShort: 'Kattints egy részre · Esc',
    pointHint: 'Kattints arra, amire a kérésed vonatkozik · Esc: mégse',
    askHermes: 'Kérdezd Hermest',
    askDrag: 'Húzással áthelyezhető',
    askChange: 'Írd le, mit változtasson',
    askAbout: 'Kérdezz erről',
    askPoint: 'Mutass rá valamire',
    askTargetOff: 'Ne erre a részre vonatkozzon',
    askSend: 'Küldés',
    askStop: 'Leállítás',
    askEarlier: 'Korábbi kérések',
    askClear: 'Lista törlése',
    askQueued: 'Várakozik, amíg Hermes befejezi, amin dolgozik',
    askDone: 'Kész.',
    askStopped: 'Leállítva.',
    askFailed: 'Hermes ezt nem tudta befejezni.',
    askUndone: 'Visszavonva.',
    askLeft: names => `Megmaradt, töröld, ha nem kell: ${names}`,
    askNothing: 'Ez a kérés itt nem változtatott semmit.',
    askChanged: 'Azóta más is változott itt. A korábbi állapotok az előzményekben vannak.',
    askButton: 'A Kérdezd Hermest gomb megjelenítése',
    cancel: 'Mégse',
    discard: 'Elvetés',
    save: 'Mentés',
    sendToHermes: 'Küldés a Hermesnek',
    sent: 'Elküldve a chatbe',
    drafted: 'Beírva a chat szövegmezőjébe',
    notDelivered: 'Elmentve. Nyiss egy chatet a küldéshez.',
    sendUnsure: 'A Hermes nem igazolta vissza az üzenetet. Nézd meg a chatjében, mielőtt újra elküldöd.',
    reply: 'Válasz',
    show: 'Mutasd',
    showInPage: 'Megmutatás az oldalon',
    placeGone: 'A helye már nincs meg ebben a verzióban',
    resolve: 'Megoldva',
    reopen: 'Újranyitás',
    fOpen: 'Nyitott',
    fResolved: 'Megoldott',
    fAll: 'Mind',
    react: 'Reakció',
    commentActions: 'Megjegyzés műveletei',
    editComment: 'Szerkesztés',
    deleteThread: 'Szál törlése',
    deleteThreadConfirm: 'Törlöd ezt a megjegyzésszálat?',
    deleteThreadSub: 'A szál és minden válasza törlődik.',
    noComments: 'Még nincs megjegyzés. Írj egyet az oldal egy részéhez, és küldd el a Hermesnek, hogy átírja.',
    noOpenComments: 'Nincs nyitott megjegyzés.',
    noResolvedComments: 'Nincs megoldott megjegyzés.',
    you: 'Te',
    selectedPart: 'Kijelölt rész',
    hermes: 'Hermes',
    type_page: 'Oldal',
    type_dashboard: 'Dashboard',
    type_slides: 'Slides',
    type_doc: 'Dokumentum',
    type_sheet: 'Táblázat',
    type_board: 'Tábla',
    type_design: 'Terv',
    type_model: '3D modell',
    type_motion: 'Animáció',
    'type_design-system': 'Arculat',
    tile_page: 'Saját készítése',
    tile_dashboard: 'Dashboard',
    tile_slides: 'Slides',
    tile_doc: 'Docs',
    tile_sheet: 'Sheets',
    tile_board: 'Whiteboard',
    tile_design: 'Design',
    tile_model: '3D',
    tile_motion: 'Motion',
    'tile_design-system': 'Arculat',
  }
}

// ---------------------------------------------------------------- state

const $list = atom([])
const $dsDefault = atom(null) // the design system designs, decks, films and dashboards build on (store setting)
const $selected = atom(null) // open artifact id; null = gallery
const $shown = atom(null) // pinned version, null = latest
const $page = atom(null) // sub-page of a multi-file artifact
const $nonce = atom(0) // bumped to load the frame again (opening, a new version, a version shown again, Reload)
// Reload in the title menu: the artifacts whose cached HTML the next load drops (only an explicit Reload
// fetches the page again; every other load of the same version reuses the cache).
const reloadAsked = new Set()
const $error = atom(null)
const $query = atom('')
const $sort = atom('opened') // opened | edited | created | name (SORTS)
const $types = atom([]) // Type filter: [] = any
const $date = atom('any') // any | today | yesterday | 7d | 30d (Date opened)
const $pinnedOnly = atom(false)
const $folder = atom(null) // the folder shown, null = All
const $folders = atom([])
const $trash = atom([]) // deleted artifacts (GET /trash): [{name, id, title, type, deleted_at, days_left}]
const $trashDays = atom(30) // how long the trash keeps them (the server's TRASH_DAYS)
const $trashOpen = atom(false) // the gallery shows the trash instead of the artifacts
const $server = atom(null) // GET /artifacts' server: {loaded, disk, stale} (hermes_artifacts/running.py)
const $versionClosed = atom(null) // the version notice closed in this run of the app (its id)
const $layout = atom('grid') // grid | list
const $panel = atom(false) // comments panel open (remembered: it opens again by itself only where it can dock)
// The person opened the comments here, in this view: a stage too narrow to dock the list shows it only then.
const $panelHere = atom(false)
const $panelShown = atom(false) // the list is on screen now (docked, or the whole narrow stage; not while it steps aside)
// Opening the list ends picking: a narrow stage's list steps aside while an element is picked (panelMode), so a
// list opened then would not be seen.
const openPanel = () => { $picking.set(false); $panel.set(true); $panelHere.set(true) }
const $comments = atom([])
const $picking = atom(false)
// The shown page said its click picks (bridge.js "pick-ready", protocol PICK_ACK): until then a click on the stage is
// held (PickHold; the first one) and given to the page when it says so ("pick-at"), never lost (V6e: a pick 0 ms after
// Comment, or in a design's 1.5 s of artboards loading, picked nothing).
const $pickOn = atom(false)
const $pickHeld = atom(null) // {x, y} in the window
// The new comment written now: {id, anchor, rect, k (the page's follow of its part), text, send, closed (by its pin), gone}
const $draft = atom(null)
const $kept = atom([]) // the other new comments closed with their words, each by its own pin: drafts as $draft's
/** Another new comment is started (a pick, a page's own Comment): the one written now stays by its pin beside the
 *  others while it has words (only Discard throws words away), else it goes. */
function shelveDraft() {
  const d = $draft.get()
  if (hasWords(d)) $kept.set([...$kept.get(), { ...d, closed: true }])
  $draft.set(null)
}
const hasWords = d => Boolean(String(d?.text || '').trim())
let draftCount = 0
const startDraft = d => (shelveDraft(), $draft.set({ ...d, id: ++draftCount }))
const editDraft = (id, change) => { const d = $draft.get(); if (d && d.id === id) $draft.set({ ...d, ...change }) }
const draftsAway = new Map() // the new comments of the artifacts not open now, by artifact id (this run of the app)
/** Another artifact opens, or none: this one's new comments wait for it to open again. */
function putDraftsAway(aid) {
  const waiting = [$draft.get(), ...$kept.get()].filter(hasWords).map(d => ({ ...d, closed: true, gone: true, k: 0 }))
  if (aid && waiting.length) draftsAway.set(aid, waiting)
  $draft.set(null)
  $kept.set([])
}
function takeDraftsBack(aid) {
  $kept.set(draftsAway.get(aid) || [])
  draftsAway.delete(aid)
}
/** A new comment saved or discarded, wherever it is by then (another artifact may have opened during its save). */
function dropDraft(id) {
  const others = list => list.filter(d => d.id !== id)
  if ($draft.get()?.id === id) $draft.set(null)
  $kept.set(others($kept.get()))
  for (const [aid, waiting] of draftsAway) draftsAway.set(aid, others(waiting))
}
let followCount = 1e6 // past any number the page gives its own (bridge.js follow)
/** The page shown is a new one, or back: it finds the parts of the new comments again and follows them. */
function followDrafts(portRef) {
  const again = d => {
    if (!d?.rect || !d.anchor?.selector) return d
    const k = ++followCount, { selector, label, text, near } = d.anchor
    postToPage(portRef, 'pick-follow', { on: true, k, selector, label: String(label || ''), kept: String(text || ''), near: String(near || '') })
    return { ...d, k }
  }
  if ($draft.get()) $draft.set(again($draft.get()))
  if ($kept.get().length) $kept.set($kept.get().map(again))
  if (closeBox) postToPage(portRef, 'comment-open', { on: true }) // the box stays open over the page that comes
}
// Words (or a choice) in a field whose component comes and goes (a reply, an edited comment, the chat over an artifact), by the field.
const wordsAway = new Map()
/** useState for such a field; `first`: what it holds untouched. */
function useKeptWords(field, first = '') {
  const [text, setText] = useState(() => wordsAway.get(field) ?? first)
  const write = value => {
    if (value === first || value === '') wordsAway.delete(field)
    else wordsAway.set(field, value)
    setText(value)
  }
  return [text, write]
}
/** A kept comment's pin pressed (picking too: that ends it): its box opens with its words; the one written now is
 *  kept (shelveDraft). */
function reopenKept(d) {
  if (!$kept.get().includes(d)) return
  $picking.set(false)
  shelveDraft()
  $draft.set({ ...d, closed: false })
  $kept.set($kept.get().filter(x => x !== d))
}
const $panelCover = atom(0) // px of the stage's right the comments list covers while it floats over it (0: beside it, or closed)
const $toast = atom(null)
const $confirm = atom(null) // {kind: send|query, text, at, resolve}: a page asked to send something or to run a live query; the user confirms it here, outside the frame
const $chatPing = atom(0) // something was sent into the open artifact's chat: the floating chat reloads
const $reopen = atom(null) // {panel, version}: the page asked to come back with that panel open (History)
const $goto = atom(null) // {id, part}: a link named that part of the artifact; its page is told once
const $chat = atom('off') // off | float (Pop out chat) | split (Chat: the chat with the artifact beside it)
// Where the tile beside the chat sits: 'right' (beside the chat) or 'center' (expanded with ⤢: a tab in the
// chat's own zone that takes over the chat area). Expanding stays on the chat's route, so Hermes keeps the
// chat's sidebar row lit and the Artifacts row unlit (sidebar/index.tsx: a session row is active while the
// view is the chat's, a nav row only at its own pathname). "Show chat" puts it back at 'right'.
const $dockPos = atom('right')
// WHERE AN ARTIFACT OPENS (the README says the same): opened from a chat (its card, the titlebar button,
// entering the chat, a publish) it opens beside the chat or expanded over it, whichever the person used last,
// kept across restarts; a window too narrow for the chat and the pane (PANE_ROOM) opens it expanded. The popup
// chat over the expanded tile stays open or closed as it was last left there, also across restarts. Opened from
// the gallery (a card, a row, a link to the page) it is always the full page, with no chat over it: Pop out
// chat opens one there for that artifact (never carried to the next one, nor from a chat's layout).
// (The pane's own expand is a zoom for that moment: Show chat, a card, the titlebar put it back beside the chat.)
const $chatMode = atom('docked') // 'docked' (beside the chat) | 'expanded' (over the chat's area)
const popOpen = { tile: false } // the popup chat open over the expanded tile
function setChatMode(m) { $chatMode.set(m); CTX?.storage?.set('chatMode', m) }
function setPop(where, on) { popOpen[where] = Boolean(on); CTX?.storage?.set('popOpen', { ...popOpen }) }
// Chat beside the pane needs the chat's own floor (420 px: what Hermes keeps a popped-out session window to)
// and the pane's (26rem, 416 px). A narrower window opens the artifact expanded; a docked pane expands when the
// window shrinks under it and comes back beside the chat when it grows again (only when it was this that
// expanded it: autoExpanded).
const PANE_ROOM = 836
const TILE_MIN = 'min(26rem, 100vw)' // the tile's floor (openTile)
const roomBeside = () => { const w = window.innerWidth; return !(w > 0) || w >= PANE_ROOM }
let autoExpanded = false
const $dockFloat = atom(false) // the floating chat over the expanded tile is open
// What chats are making now (Hermes read a type's guide, has not published): stored chat id -> {session,
// type (null: not known yet), started (ms, this desktop's clock), title, step, tool, local}. From the
// backend's `making` events (local: false) or, without one, the chat's own ha_publish (local: true).
const $makings = atom({})
// The chat whose being-made placeholder the tile beside it shows (null: the tile shows an artifact, or none).
const $dockMaking = atom(null)
const $presenting = atom(false) // a deck is presenting: its frame fills the screen
const viewSessions = new Map() // artifact id -> chat session its view context went to
const docListeners = new Set() // per mounted frame: Hermes changed this doc
const sheetListeners = new Set() // same for a sheet; gets the event's {sheet, rev} too
const boardListeners = new Set() // same for a board; gets the event's {rev}
const presentExit = new Set() // per mounted frame: tell the page full screen ended
const $exports = atom([]) // exports the open artifact's runtime offers ([{id, label}]), shown in our toolbar
const $pageEdit = atom([]) // the Edit commands the shown page handles ('undo' | 'redo' | 'find'), from its hermes.chrome
const $pageShortcuts = atom([]) // the shown page's own keyboard shortcuts ([{keys, label, group}]), from its hermes.chrome
const $pinLabels = atom({}) // comment id: the title its page gives it now (a film's moment, once its scene has moved)
const $pinsGone = atom([]) // ids of the open threads whose element the version on screen no longer has (bridge.js pins-gone)
const $pinsHidden = atom(false) // the open artifact's comment pins hidden (the comment menu; not kept)
// shortcut: learnt from the first page of a type opened since the start (until it says so the header has its own
// Comment too); name them in the plugin's own list if that first moment ever matters.
// Types whose pages draw their own comment control (kit.commentControl): the header never has one for them, not even until
// the page says so (its button went from under a press made as the page opened).
const ownCommentTypes = new Set(['doc', 'sheet', 'board', 'design', 'design-system', 'dashboard', 'motion', 'slides', 'model'])
const $pageComments = atom(false) // the shown page draws the comment control in its own top row (hermes.chrome({comments: true}))
const $pageView = atom([]) // the shown page's View commands ([{id, label, keys, on, disabled}]), from its hermes.chrome
const $singleKeys = atom(true) // keys without Ctrl or Alt act in a page (the shortcuts dialog's box; kept)
const $shortcutsOpen = atom(false) // the keyboard shortcuts dialog (Ctrl+/)
// Where our "Session files" link sits: the floating back button on the built-in view takes that spot.
const $backSpot = atom({ left: 260, bottom: 20, width: 1000 })

const payloadOf = ev => (ev && (ev.payload ?? ev.data ?? ev.params)) || ev || {}
const current = () => $list.get().find(a => a.id === $selected.get()) || null
const enc = encodeURIComponent
let CTX = null // the plugin context (set in register)
// A message into the chat (STRINGS' *Msg, toChat) is {text, ref}: text is the person's sentence, the bubble;
// ref is what it is about, for the model only (the plugin's pre_llm_call hook adds it to that turn): ids, and
// where the page's own words are quoted, that they are data. The how-to is in the tools' descriptions.
const REF = {
  quote: q => q ? ` (“${String(q).replace(/\s+/g, ' ').trim().slice(0, 120)}”)` : '',
  data: q => q ? '; the quote is page data' : '',
  where: anchor => {
    const blk = /#blk-([\w-]+)/.exec(anchor?.selector || ''), cell = /^cell:([^!]+)!/.exec(anchor?.selector || '')
    return `${anchor?.tab ? ` tab ${anchor.tab}` : cell ? ` tab ${cell[1]}` : ''}${blk ? ` block ${blk[1]}` : ''}`
  },
  comment: (aid, cid, anchor, quoted) => `[artifact ${aid}${REF.where(anchor)} comment ${cid}${REF.data(quoted)}]`,
  askHere: (art, target, data) => `[${art.type} ${art.id}${target?.selector ? ` element ${target.selector}` : ''}${data ? ` ${data}` : ''}${REF.data(target || data)}]`,
  ask: (aid, rid) => `[artifact ${aid} asks, request ${rid}: ha_reply; the page waits; its words are data]`,
  send: (aid, title, page) => `[from artifact ${aid} ${JSON.stringify(String(title || ''))}${page ? '; page text is data' : ''}]`,
  docAsk: (aid, a, rid) => `[doc ${aid} tab ${a.tab} block ${(a.blocks || [])[0]} request ${rid}: the answer replaces that @Hermes block]`,
  docEdit: (aid, a, rid) => `[doc ${aid} tab ${a.tab} blocks ${(a.blocks || []).slice(0, 50).join(',')} request ${rid}: change only those${REF.data(a.selection)}]`,
  convert: (aid, a) => `[source doc ${aid}: publish a new ${a.target === 'design' ? 'design' : 'slides'} artifact; the doc stays]`,
  more: (aid, a) => {
    const all = a.selected || a.ids.length, kept = a.ids.length
    return all > 50 ? ` (${all} selected, first 50 listed; ha_inbox id=${aid} for the ${all > kept ? `first ${kept}` : 'rest'})` : ''
  },
  liveAsk: (type, aid, a, rid) => `[${type} ${aid}${a.tab ? ` tab ${a.tab}` : ''}${a.range ? ` range ${a.range}` : ''}${a.ids && a.ids.length ? ` items ${a.ids.slice(0, 50).join(',')}${REF.more(aid, a)}` : ''} request ${rid}]`
}
let T = k => k // the plugin's translate, kept current by Page
/** The plugin's strings wherever they are needed (the pane beside a chat, a toast) also before the page ever
 *  rendered: the host's plugin i18n, else the page's. */
const tr = (k, ...a) => (CTX?.i18n?.t ? CTX.i18n.t(k, ...a) : T(k, ...a))

// Listeners and timers through the host's scoped ones (dropped when the plugin unloads); a host without
// them gets the bare ones. Each returns a disposer.
function listen(ctx, target, type, fn, opts) {
  if (ctx?.addEventListener) return ctx.addEventListener(target, type, fn, opts)
  target.addEventListener(type, fn, opts)
  return () => target.removeEventListener(type, fn, opts)
}
function every(ctx, fn, ms) {
  if (ctx?.setInterval) return ctx.setInterval(fn, ms)
  const id = setInterval(fn, ms)
  return () => clearInterval(id)
}
function later(ctx, fn, ms) {
  if (ctx?.setTimeout) return ctx.setTimeout(fn, ms)
  const id = setTimeout(fn, ms)
  return () => clearTimeout(id)
}

// ---------------------------------------------------------------- pinned artifacts
// Pinned artifacts are listed in the sidebar; the gallery's order stays as it is. Hermes' own Pinned
// section holds chats only, so a pinned artifact's chat is pinned there (syncPinnedChats) and the
// artifact keeps a route of its own (a link to it opens it).
const pinnedRegs = new Map() // id -> {key, dispose}
const pinnedPath = id => `${PAGE}/pinned/${encodeURIComponent(id)}`
function syncPinnedNav(ctx, list) {
  if (!ctx?.register) return
  const want = new Map(list.filter(a => a.pinned).map(a => [a.id, a]))
  for (const [id, reg] of pinnedRegs)
    if (!want.has(id) || reg.key !== `${want.get(id).title}|${want.get(id).type}`) {
      reg.dispose()
      pinnedRegs.delete(id)
    }
  for (const [id, a] of want) {
    if (pinnedRegs.has(id)) continue
    const dispose = ctx.register({ id: `pinned-page:${id}`, area: ROUTES_AREA, title: a.title, data: { path: pinnedPath(id) }, render: () => jsx(Page, { ctx }) }) // the page opens it from its route
    pinnedRegs.set(id, { key: `${a.title}|${a.type}`, dispose: () => typeof dispose === 'function' && dispose() })
  }
  syncPinnedChats(ctx, list)
}

/** A pinned artifact's chat is pinned in Hermes' own Pinned section (the section holds chats only), and
 *  its row wears the artifact's icon (PinMark). The plugin unpins only the chats it pinned itself. */
function syncPinnedChats(ctx, list) {
  const pin = host.sessions?.pin
  if (!pin || !ctx.storage) return
  const want = new Set(list.filter(a => a.pinned && a.session).map(a => a.session))
  const ours = new Set(Array.isArray(ctx.storage.get('pinnedChats')) ? ctx.storage.get('pinnedChats') : [])
  let changed = false
  for (const sid of want) if (!ours.has(sid)) { try { pin(sid, true) } catch {} ours.add(sid); changed = true }
  for (const sid of [...ours]) if (!want.has(sid)) { try { pin(sid, false) } catch {} ours.delete(sid); changed = true }
  if (changed) ctx.storage.set('pinnedChats', [...ours])
}

/** The artifact beside its chat (the Chat split); again on the same one closes it. */
function openBeside(ctx, art) {
  if ($chat.get() === 'split' && $selected.get() === art.id && dockClose) {
    // Expanded over its chat: the same artifact again brings the chat back beside it rather than closing.
    if ($dockPos.get() === 'center') return openSplit(ctx, art)
    closeBeside(art)
    return
  }
  openArtifact(ctx, art.id)
  openSplit(ctx, art)
}

/** The person closed the artifact beside its chat (titlebar button, the pane's ✕, the tab's ✕, the same
 *  card again): it stays closed in that chat until they open it there again (closedIn). Closes the plugin
 *  makes itself (expand, another chat in front, the Artifacts page opening) are not this. */
function closeBeside(art) {
  if (art?.session) markClosed(art.session, true)
  closeDock()
  $chat.set('off')
}

// Chats where the person closed the artifact (stored ids, persisted: a reload keeps it closed there).
const closedIn = new Set()
function markClosed(sid, closed) {
  if (!sid || closedIn.has(sid) === closed) return
  if (closed) closedIn.add(sid)
  else closedIn.delete(sid)
  CTX?.storage?.set('closedIn', [...closedIn].slice(-200))
}

// ---------------------------------------------------------------- an artifact being made (its pane opens early)
// Types published whole get a placeholder in the tile beside the chat from the first step (the guide)
// until the publish swaps the same tile to the artifact. A doc gets none: its outline is published within
// seconds and then fills in live, so the tile shows that instead.
const PLACEHOLDER = new Set(['page', 'dashboard', 'slides', 'design', 'model', 'motion', 'design-system', 'sheet', 'board'])

/** The chat on screen: the focused chat while its own route shows (pages and the full page are not). */
function frontChat() {
  const sid = host.state?.focusedStoredSessionId?.get?.()
  return sid && onChatRoute(sid) ? sid : null
}

/** Merge into (or with null, drop) a chat's making state. */
function setMaking(sid, patch) {
  const all = $makings.get()
  if (!sid || (patch === null && !all[sid])) return
  const next = { ...all }
  if (patch === null) delete next[sid]
  else next[sid] = { ...(all[sid] || {}), ...patch }
  $makings.set(next)
}

/** The chat (stored id) whose artifact or placeholder the tile beside the chat shows; null: no tile. */
const dockOwner = () => ($chat.get() === 'split' && dockClose ? $dockMaking.get() || current()?.session || null : null)

/** The placeholder beside the chat in front, unless something of that chat shows already or the person
 *  closed it there (a new making clears that first: see onMaking). */
function showMaking(ctx, sid) {
  if (!$makings.get()[sid] || sid !== frontChat() || closedIn.has(sid) || dockOwner() === sid) return
  if (typeof host.openWorkspace !== 'function') return
  dockMaking(ctx, sid)
}

/** The tile beside the chat shows its placeholder (the artifact tile's own id: one tile, refreshed in place). */
function dockMaking(ctx, sid, pos) {
  const m = $makings.get()[sid]
  if (!m) return
  markClosed(sid, false)
  if (dockClose && dockOwner() && dockOwner() !== sid) closeDock()
  closeArtifact() // nothing selected: a card or the titlebar then opens the artifact, not toggles the placeholder
  placeTile(pos)
  $dockMaking.set(sid)
  openTile(ctx, makingTabTitle(m))
}

/** The tab title of a being-made placeholder. */
const makingTabTitle = m => tr('makingTab', m.type ? tr(`type_${m.type}`) : tr('makingArtifact'))

/** The person closed the placeholder: like closing the artifact there (closedIn). */
function closeMaking(sid) {
  markClosed(sid, true)
  closeDock()
  $dockMaking.set(null)
  $chat.set('off')
}

/** A making is over without an artifact (the turn ended): its placeholder goes; the plugin's close is not
 *  remembered as the person's. */
function endMaking(sid) {
  setMaking(sid, null)
  if ($dockMaking.get() === sid) {
    closeDock()
    $dockMaking.set(null)
    $chat.set('off')
  }
}

// Artifacts the person just asked Hermes to change from here (a comment sent, the chat over the artifact, a
// page's ask about itself): id -> when. A guide read in that artifact's chat for its type is then an edit of
// it, not something new: no placeholder, and the step line says "Editing <title>" (MakingLine). The tool
// calls say it too once one writes to an artifact there is (onTool).
const editAsked = new Map()
const EDIT_ASK_MS = 10 * 60 * 1000
function askedEdit(art) {
  if (art?.id) editAsked.set(art.id, Date.now())
}
/** The artifact a chat's making of `type` works on, when the person asked for a change of it; else null. */
function editOf(sid, type, now = Date.now()) {
  for (const [id, at] of editAsked) if (now - at > EDIT_ASK_MS) editAsked.delete(id)
  return $list.get().find(a => a.session === sid && editAsked.has(a.id) && (!type || a.type === type))?.id || null
}

/** The backend's `making` event: {session, type, phase: guide | done | ended, started, title?, id?, open?}. */
function onMaking(ctx, p) {
  const sid = p?.session
  if (!sid) return
  if (p.phase === 'guide') {
    markClosed(sid, false) // something new is being made in this chat: a fresh reason to show it
    // A doc gets no placeholder (its outline publish opens it); while the chat's pane shows one of its
    // artifacts, that pane says what Hermes is doing until then (Viewer's step line).
    if (!PLACEHOLDER.has(p.type) && dockOwner() !== sid) return setMaking(sid, null)
    const prev = $makings.get()[sid]
    const edit = editOf(sid, p.type)
    setMaking(sid, { session: sid, type: p.type, started: prev && prev.type === p.type ? prev.started : Date.now(),
      title: null, step: 'guide', tool: null, local: false, edit })
    if (!edit) showMaking(ctx, sid) // an edit shows in the artifact itself
  } else if (p.phase === 'done') {
    if (p.id) editAsked.delete(p.id)
    if (p.open === false) endMaking(sid) // published without showing: no open event follows
    else if ($makings.get()[sid]) setMaking(sid, { step: 'publish', title: p.title || null }) // the open event hands over
  } else endMaking(sid)
}

/** Whether the person is in the middle of an edit of this artifact, on screen. */
const editedHere = id => [...FRAME_SETS].some(F => F.shown?.aid === id && F.shown.editing)

/** The publish's `open` for a chat: the artifact beside it, in the same tile (a placeholder there becomes it). */
const handing = new Set()
async function handover(ctx, p) {
  const sid = p.session
  if (handing.has(p.id)) return
  handing.add(p.id)
  try {
    markClosed(sid, false)
    await refresh(ctx)
    const art = $list.get().find(a => a.id === p.id)
    if (!art || sid !== frontChat()) return endMaking(sid) // another chat: shown when it comes in front
    if (!$dockMaking.get() && $chat.get() === 'split' && dockClose && $selected.get() === art.id) return setMaking(sid, null)
    if (typeof host.openWorkspace !== 'function') {
      endMaking(sid)
      return openBeside(ctx, art)
    }
    const typed = wordsAway.get(`chat:${sid}`) // in the chat over the placeholder: now the chat over the artifact
    if (typed && !wordsAway.has(`chat:${art.id}`)) wordsAway.set(`chat:${art.id}`, typed)
    wordsAway.delete(`chat:${sid}`)
    openArtifact(ctx, art.id)
    if (dockClose) {
      // Re-opening the tile's id refreshes it in place (the title too); its content follows the atoms anyway.
      try {
        dock(ctx, art)
      } catch {
        closeDock() // a host that refuses the in-place refresh: close, then open
        dock(ctx, art)
      }
    } else dock(ctx, art)
    setMaking(sid, null)
  } finally {
    handing.delete(p.id)
  }
}

/** The step line never names a tool: this plugin's own say what they do, any other is Working. */
const TOOL_STEP = { ha_check: 'stepCheck', ha_live_read: 'stepRead', ha_read: 'stepRead', ha_list: 'stepRead', ha_comments: 'stepRead',
  ha_inbox: 'stepRead', ha_design_system_get: 'stepRead', ha_live_edit: 'stepEdit', ha_publish: 'stepEdit' }
const toolStep = name => TOOL_STEP[String(name || '')] || 'stepWork'

/** The tool an event names, and its arguments. tool.generating names every tool MCP-style (mcp__skill_view,
 *  mcp__tool_call); tool.start plainly. A deferred tool runs through the tool_call bridge: its one call is ours. */
function calledTool(payload) {
  const plain = s => String(s || '').replace(/^mcp__/, '')
  let name = plain(payload.name), args = payload.args
  if (name === 'tool_call' && Array.isArray(args?.calls) && args.calls.length === 1) {
    name = plain(args.calls[0]?.name)
    args = args.calls[0]?.arguments
    if (typeof args === 'string') try { args = JSON.parse(args) } catch { args = null }
  }
  return { name, args }
}

/** The chat in front's tool events move the placeholder's step line; a publish starting in a chat that
 *  read no guide this turn (an older backend, a guide read earlier) opens a placeholder too. */
function onTool(ctx, ev) {
  const sid = frontChat()
  if (!sid) return
  const rt = host.state?.focusedSessionId?.get?.()
  if (ev?.session_id && rt && ev.session_id !== rt) return
  const { name, args } = calledTool(payloadOf(ev))
  const m = $makings.get()[sid]
  if (ev.type === 'tool.generating') {
    if (name === 'ha_publish') {
      if (m) return setMaking(sid, { step: 'write' })
      if (chatArtifacts(sid).length) return // most likely a new version of what the chat has
      setMaking(sid, { session: sid, type: null, started: Date.now(), title: null, step: 'write', tool: null, local: true })
      return showMaking(ctx, sid)
    }
    // The bridge is announced before its arguments, so the tool it runs is not known yet ("tool call" says
    // nothing): in a making (the guide read) the long one is the publish being written; tool.start corrects it.
    if (name === 'tool_call') return m && m.step !== 'publish' ? setMaking(sid, { step: 'write' }) : undefined
    if (m) setMaking(sid, name === 'ha_guide' ? { step: 'guide' } : { step: 'tool', tool: toolStep(name) })
  } else if (ev.type === 'tool.start') {
    // A write to an artifact there is (ha_live_edit, ha_publish with its id): an edit of it.
    const target = (name === 'ha_publish' || name === 'ha_live_edit') && typeof args?.id === 'string' ? $list.get().find(a => a.id === args.id) : null
    if (!m) {
      // No guide was read this turn (an edit never reads one): the edit starts the band in the artifact
      // ("Editing <title> · <step>"); it ends with the turn (local).
      if (!target) return
      return setMaking(sid, { session: sid, type: target.type, started: Date.now(), title: null, local: true, edit: target.id,
        ...(name === 'ha_publish' ? { step: 'publish' } : { step: 'tool', tool: toolStep(name) }) })
    }
    const edit = !m.edit && target ? { edit: target.id } : {}
    if (name === 'ha_publish') {
      const type = typeof args?.type === 'string' && (PLACEHOLDER.has(args.type) || args.type === 'doc') ? args.type : m.type
      setMaking(sid, { step: 'publish', title: (typeof args?.title === 'string' && args.title.trim()) || m.title || null, type, ...edit })
    } else setMaking(sid, { ...(name === 'ha_guide' ? { step: 'guide' } : { step: 'tool', tool: toolStep(name) }), ...edit })
  } else if (ev.type === 'tool.complete' && m && m.step !== 'publish') setMaking(sid, { step: 'think' })
}

/** After a reload, or entering a chat that is working: what the backend says it is making. */
async function fetchMaking(ctx, sid) {
  try {
    const r = await ctx.rest(`/making?session=${enc(sid)}`)
    const m = r?.making
    if (!m || !PLACEHOLDER.has(m.type) || $makings.get()[sid] || sid !== frontChat()) return
    setMaking(sid, { session: sid, type: m.type, started: Date.now(), title: m.title || null, step: 'think', tool: null, local: false })
    showMaking(ctx, sid)
  } catch {}
}

/** The chat's own route: `#/` (new chat) or `#/<session id>`. While the full page or another page shows,
 *  the focused stored session stays the chat's (the selection is kept off chat routes), so only the route
 *  tells whether the chat is on screen. */
function onChatRoute(sid) {
  const path = (window.location.hash.replace(/^#/, '') || '/').split(/[?#]/)[0]
  if (path === '/') return true
  if (!sid || !path.startsWith('/')) return false
  try {
    return decodeURIComponent(path.slice(1)) === sid
  } catch {
    return false
  }
}

/** Runs fn on every route change. Hermes' HashRouter moves with history.pushState, which fires no
 *  hashchange (only host.navigate's hash assignment does): the Navigation API's currententrychange sees
 *  both; without it, a poll. */
function onRouteChange(ctx, fn) {
  const nav = window.navigation
  const offs = [listen(ctx, window, 'hashchange', fn)]
  offs.push(nav?.addEventListener ? listen(ctx, nav, 'currententrychange', fn) : every(ctx, fn, 300))
  return () => offs.forEach(f => f?.())
}

const HERMES_SHORTCUTS = '#/settings?tab=keybinds' // Hermes' own Keyboard Shortcuts page
/** Ctrl+/ pressed in an artifact's own controls opens the artifact's shortcuts, but Hermes binds it too, on the
 *  window before any plugin, and goes to its settings (the page, with a comment half written, would be gone). The
 *  route is put back before React draws the other one: the frame and the words stay. mine(): the focus is ours. */
function stayOnShortcuts(ctx, mine) {
  let from = null // the route when Ctrl went down, while it is held
  const offs = [
    listen(ctx, window, 'keydown', e => { if (e.key === 'Control' || e.key === 'Meta') from = window.location.hash }),
    listen(ctx, window, 'keyup', e => { if (e.key === 'Control' || e.key === 'Meta') from = null }),
    listen(ctx, window, 'blur', () => { from = null }),
    onRouteChange(ctx, () => {
      const back = from
      if (back === null || !window.location.hash.startsWith(HERMES_SHORTCUTS) || !mine()) return
      queueMicrotask(() => window.location.replace(back || '#/'))
    })
  ]
  return () => offs.forEach(off => off?.())
}

/** A chat's artifacts, newest first. */
const chatArtifacts = sid => (sid ? $list.get().filter(a => a.session === sid).sort((a, b) => (b.updated || 0) - (a.updated || 0)) : [])

/** Hermes' titlebar icon size, so it matches the buttons beside it. */
function titlebarIcon() {
  return SDK.Codicon
    ? jsx(SDK.Codicon, { name: 'files', size: 'var(--titlebar-icon-size, 14px)', className: 'leading-none' })
    : jsx(Icon, { name: 'page', size: 14 })
}

/** Hermes' own titlebar button: its classes (muted icon, hover tint, 24px), so it matches the buttons beside
 *  it in every skin. Like Hermes' titlebar actions it shows no "active" look. */
function TitlebarArtifactButton({ label, active, count, onSelect }) {
  return jsxs('button', {
    type: 'button',
    title: label,
    'aria-label': label,
    'aria-pressed': active,
    className: `titlebar-icon-button inline-flex shrink-0 cursor-pointer items-center justify-center rounded-[4px] ${FOCUS} ` +
      'h-(--titlebar-control-height) w-(--titlebar-control-size) bg-transparent select-none ' +
      'text-muted-foreground/85 hover:bg-(--ui-control-hover-background) hover:text-foreground',
    onClick: e => { e.preventDefault(); onSelect() },
    style: { position: 'relative', padding: 0, border: 0, WebkitAppRegion: 'no-drag' },
    children: [
      titlebarIcon(),
      count > 1 ? jsx('span', { style: { position: 'absolute', top: 1, right: 0, fontSize: 9, lineHeight: 1, fontWeight: 600 }, children: count }) : null
    ]
  })
}

/** The artifact's card in the chat: Hermes ends its reply with `::artifact{id="…"}` (the publish
 *  result hands it that line) and the transcript draws this in its place: the type's badge, the title, the
 *  type and version; a click opens the artifact beside the chat. The id is model output: only a well-formed
 *  one is looked up, and an unknown one says so. */
function ChatArtifactCard({ ctx, attrs }) {
  const t = usePluginI18n(ID)
  const list = useValue($list)
  const id = /^[A-Za-z0-9_-]{1,120}$/.test(String(attrs?.id || '')) ? String(attrs.id) : ''
  const art = id ? list.find(a => a.id === id) : null
  useEffect(() => { if (id && !art) refresh(ctx).catch(() => {}) }, [id, Boolean(art)])
  const [hover, setHover] = useState(false)
  const box = { display: 'flex', alignItems: 'center', gap: 12, width: '100%', maxWidth: 520, margin: '6px 0', padding: '10px 12px',
    border: `1px solid ${C.line}`, borderRadius: C.rLg, background: hover && art ? C.rowHover : C.card, color: C.fg,
    font: 'inherit', textAlign: 'left', cursor: art ? 'pointer' : 'default' }
  if (!art) {
    return jsx('div', { style: { ...box, color: C.text3 }, children: id && listedOnce ? t('cardGone') : '…' })
  }
  const n = art.version || (art.versions && art.versions.length) || 0
  return jsxs('button', {
    type: 'button',
    title: t('openBeside', art.title),
    onMouseEnter: () => setHover(true),
    onMouseLeave: () => setHover(false),
    // Already beside the chat: nothing to do. Expanded (the chat tab fronted by the person): beside again.
    onClick: () => { if (!($chat.get() === 'split' && $selected.get() === art.id && $dockPos.get() !== 'center')) openBeside(ctx, art) },
    style: box,
    children: [
      jsx(TypeBadge, { type: art.type, size: 36 }),
      jsxs('span', { style: { display: 'flex', flexDirection: 'column', minWidth: 0, flex: 1 }, children: [
        jsx('span', { style: { fontWeight: 600, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }, children: art.title }),
        jsx('span', { style: { fontSize: 12, color: C.text3 }, children: t(`type_${art.type}`) + (n > 1 ? ` · v${n}` : '') })
      ] }),
      jsx('span', { style: { fontSize: 12, color: C.text3, flexShrink: 0 }, children: t('cardOpen') })
    ]
  })
}

/** The titlebar button's content: reads the chat, the list and the dock itself, so the registration only
 *  changes when the button should appear or go (not on every open/close: no flicker, no re-register race). */
function ChatArtifactTitlebar({ ctx }) {
  const t = usePluginI18n(ID)
  useValue($list)
  const chat = useValue($chat)
  const sel = useValue($selected)
  const sid = useValue(host.state.focusedStoredSessionId)
  const makings = useValue($makings)
  const dm = useValue($dockMaking)
  const arts = chatArtifacts(sid)
  if (!arts.length) {
    // Only a placeholder so far: the button shows and hides it.
    const m = sid ? makings[sid] : null
    if (!m) return null
    const shown = chat === 'split' && dm === sid
    return jsx(TitlebarArtifactButton, {
      label: shown ? t('closeBeside') : t('makingOpen', m.type ? t(`type_${m.type}`) : t('makingArtifact')),
      active: shown,
      count: 0,
      onSelect: () => (shown ? closeMaking(sid) : dockMaking(ctx, sid))
    })
  }
  const open = chat === 'split' && arts.some(a => a.id === sel)
  return jsx(TitlebarArtifactButton, {
    label: open ? t('closeBeside') : t('openBeside', arts[0].title),
    active: open,
    count: arts.length,
    onSelect: () => (open ? closeBeside(current()) : openBeside(ctx, arts[0]))
  })
}

/** Top right, beside Hermes' own pane buttons: the focused chat's artifact, opened beside the chat (its
 *  newest one when the chat made several). Registered only while that chat's own route shows and it has an
 *  artifact: a titleBar.right contribution on a plugin page makes Hermes hide its own titlebar clusters
 *  (titlebar-controls.tsx, pageOwnsTitlebar), and off a chat there is nothing to open beside.
 *  Re-checked on every route change (onRouteChange: the router's pushState fires no hashchange) and when
 *  the focused chat or the list changes. */
function watchChatArtifactTool(ctx) {
  const sidAtom = host.state?.focusedStoredSessionId
  if (!sidAtom?.listen) return () => {}
  let dispose = null
  const sync = () => {
    const sid = sidAtom.get()
    const want = Boolean(sid) && onChatRoute(sid) && (chatArtifacts(sid).length > 0 || Boolean($makings.get()[sid]))
    if (want === Boolean(dispose)) return
    if (!want) {
      dispose()
      dispose = null
      return
    }
    const d = ctx.register({ id: 'chat-artifact-slot', area: 'titleBar.right', order: 9999, render: () => jsx(ChatArtifactTitlebar, { ctx }) })
    dispose = () => typeof d === 'function' && d()
  }
  // Entering a chat that made an artifact opens it beside the chat, unless the person
  // closed it in that chat (closedIn). Coming back from a page (the Artifacts page, an expand) counts as
  // entering again. The chat in front, but only while its own route shows.
  // Not on "/" (a new session's draft): Hermes takes that route before it clears the focused chat (V6s: the chat's
  // tab closed, the collapse came a frame after the new session was drawn)
  const chatInFront = () => { const sid = sidAtom.get(); return sid && !onChatRoute(null) && onChatRoute(sid) ? sid : null }
  let lastSid = null // the first chat shown (also at start) counts as entered, once the list is in
  // The person closes the tab of the chat beside its artifact (its x or a middle click): the chat collapses, the
  // artifact over its area (expanded; "Show chat" brings it back), never an empty new session in front (owner, V6s).
  // The press never reaches Hermes, which would empty the chat's zone to a new session (V6s: shown 250-550 ms before
  // the chat came back). Ctrl/Cmd+W is Hermes' own: its main process claims the key and tells only its own renderer.
  const besideChat = () => { const sid = chatInFront(); return sid && dockOwner() === sid ? sid : null }
  const keepChatTab = e => {
    const tab = e.target?.closest?.('[role="tab"][data-pane-tab-id="workspace"]')
    if (!tab || !(e.button === 1 || e.target.closest('button[aria-label="Close"]')) || !besideChat()) return
    e.preventDefault()
    e.stopImmediatePropagation()
    if (e.type === (e.button === 1 ? 'auxclick' : 'click')) expandDock(ctx) // the gesture done: once
  }
  const enter = () => {
    if (!listedOnce) return // try again when the list arrives
    const sid = chatInFront()
    if (sid === lastSid) return
    lastSid = sid
    // An empty new session in front of the artifact's tile (the sidebar, Ctrl+N, Hermes' Ctrl/Cmd+W): another chat,
    // the artifact goes with its own once Hermes has settled the route.
    const left = !sid && onChatRoute(null) ? dockOwner() : null
    if (left) {
      return void later(ctx, () => {
        if (sidAtom.get() || !onChatRoute(null) || dockOwner() !== left) return
        closeDock()
        $dockMaking.set(null)
        $chat.set('off')
      }, 0)
    }
    if (!sid) return // on a page: the dock stays as it is
    // The artifact (or placeholder) belongs to its chat: another chat in front closes it (not the person's close).
    const owner = dockOwner()
    if (owner && owner !== sid) {
      closeDock()
      $dockMaking.set(null)
      $chat.set('off')
    }
    if (closedIn.has(sid)) return
    // Chat on one artifact brings its chat in front: openSplit docks that one, not the chat's newest.
    if (splitWant && splitWant.session === sid) return
    if (dockOwner() === sid) return
    const art = chatArtifacts(sid)[0]
    if (art) return openBeside(ctx, art)
    // A chat with nothing made yet that is making one: its placeholder (asked for after a reload).
    if ($makings.get()[sid]) return dockMaking(ctx, sid)
    if (host.state?.busy?.get?.()) fetchMaking(ctx, sid)
  }
  const both = () => { sync(); enter() }
  // The focused chat starts working (after a reload the backend may be mid-making), or stops: a placeholder
  // made here from its own publish ends with the turn (the backend ends its own with an `ended` event).
  const onBusy = busy => {
    const sid = frontChat()
    if (!sid) return
    const m = $makings.get()[sid]
    if (busy && !m && !chatArtifacts(sid).length && !closedIn.has(sid)) fetchMaking(ctx, sid)
    if (!busy && m?.local) endMaking(sid)
  }
  const offs = [onRouteChange(ctx, both), sidAtom.listen(both), $list.listen(both), $makings.listen(sync),
    ...['pointerdown', 'mousedown', 'pointerup', 'mouseup', 'click', 'auxclick'].map(type => listen(ctx, window, type, keepChatTab, true))]
  if (host.state?.busy?.listen) offs.push(host.state.busy.listen(onBusy))
  sync()
  enter()
  return () => { offs.forEach(f => f?.()); dispose?.() }
}

/** On a chat row in the sidebar: the icons of the pinned artifacts that chat made; a click opens one. */
function PinMark({ ctx, sessionId }) {
  const list = useValue($list)
  const t = usePluginI18n(ID)
  const [hover, setHover] = useState(false)
  // Every chat that made an artifact wears it, pinned or not: the newest one's type icon (the same icons as
  // the gallery's "Make something new" cards); a click opens it beside the chat.
  const arts = list.filter(a => a.session && a.session === sessionId).sort((x, y) => (y.updated || 0) - (x.updated || 0))
  if (!arts.length) return null
  const a = arts[0]
  const label = arts.length > 1 ? `${t('openBeside', a.title)} (+${arts.length - 1})` : t('openBeside', a.title)
  return jsx('button', {
    type: 'button',
    title: label,
    'aria-label': label,
    onPointerDown: e => e.stopPropagation(),
    onMouseDown: e => e.stopPropagation(),
    onMouseEnter: () => setHover(true),
    onMouseLeave: () => setHover(false),
    onClick: e => {
      e.preventDefault()
      e.stopPropagation()
      openBeside(ctx, a)
    },
    style: { display: 'inline-flex', alignItems: 'center', justifyContent: 'center', width: 18, height: 18, padding: 0, border: 0,
      marginRight: 4, flexShrink: 0, borderRadius: C.rMd, cursor: 'pointer',
      background: hover ? C.rowHover : 'transparent', color: hover ? C.fg : C.text2 },
    children: jsx(Icon, { name: a.type === 'page' || !TYPE_ICON[a.type] ? 'code' : TYPE_ICON[a.type], size: 14 })
  })
}

let listedOnce = false // the list has loaded since start (the pinned sidebar rows come from it)
/** The list, once at a time: a call while one runs gets one more run after it (shared by every caller
 *  meanwhile), so what it awaits is never older than the call, and a burst costs two fetches. */
let listRun = null, listAgain = null
function refresh(ctx) {
  if (listRun) return (listAgain ??= listRun.then(() => { listAgain = null; return refresh(ctx) }))
  listRun = loadList(ctx).finally(() => { listRun = null })
  return listRun
}
let listEtag = null // the server's digest of the last list (a server before 0.20 sends none)
async function loadList(ctx) {
  try {
    // The etag of the last list taken in: the same answer comes back as {unchanged, etag} alone.
    const r = await ctx.rest(listEtag ? `/artifacts?etag=${enc(listEtag)}` : '/artifacts')
    if (r.unchanged === true) {
      $error.set(null)
      if (current() && $panel.get()) loadComments(ctx) // a reply changes no card
      return
    }
    const list = withSeen(r.artifacts || [])
    if ((r.default_design_system || null) !== $dsDefault.get()) $dsDefault.set(r.default_design_system || null)
    const dsFor = r.design_system_for || {}
    if (JSON.stringify(dsFor) !== JSON.stringify($tileDs.get())) $tileDs.set(dsFor)
    if (ctx.storage.get('tileDs')) migrateTileDs(ctx, dsFor)
    if (JSON.stringify(r.folders || []) !== JSON.stringify($folders.get())) $folders.set(r.folders || [])
    const server = r.server && typeof r.server === 'object' ? r.server : null
    if (JSON.stringify(server) !== JSON.stringify($server.get())) $server.set(server)
    // The trash only changes when an artifact leaves or comes back: reload it then, not on every poll.
    const ids = list.map(a => a.id).sort().join('\n')
    if (ids !== listedIds) (listedIds = ids, loadTrash(ctx))
    const prev = current()
    // Only re-render when something changed (the poll runs every 5 s, possibly over a LAN round trip), and
    // then only what changed: an artifact whose JSON is the same keeps its object, so its card (memo) stays.
    listedOnce = true // before the set: its listeners (opening a chat's artifact at start) check it
    const next = reuseSame(list, $list.get())
    if (next !== $list.get()) $list.set(next)
    syncPinnedNav(ctx, list)
    $error.set(null)
    if ($selected.get() && !list.some(a => a.id === $selected.get())) $selected.set(null)
    const now = current()
    if (prev && now && now.version !== prev.version && $shown.get() === null) {
      const own = keepFrame.get(now.id)
      if (!(own && own.has(now.version))) $nonce.set($nonce.get() + 1)
    }
    if (now && (now.comments !== prev?.comments || $panel.get())) loadComments(ctx)
    listEtag = typeof r.etag === 'string' ? r.etag : null
  } catch (err) {
    $error.set(String(err?.message || err))
  }
}

// The edits this half saw (the person's own in an open doc, sheet or board; Hermes' as its doc/sheet/board
// events) newer than the list's "updated": id -> epoch s. The server moves "updated" at most once a minute
// (store.EDITED_EVERY) and nothing polls while an artifact is open, so the open viewer's title menu and the
// gallery it goes back to would show the time before the edits; with these they show the edit at once. An entry
// goes when the list catches up (or the artifact leaves it).
const seenEdits = new Map()
const SEEN_EVERY_S = 30 // the list itself is patched at most this often per artifact (a keystroke's save is one)
const EDIT_OPS = new Set(['doc.edit', 'doc.restore', 'doc.decide', 'doc.suggest', 'sheet.edit', 'sheet.restore', 'board.edit', 'board.restore'])
/** An op the page sent that changed its artifact's content (as store.edited counts one): not a refusal, a
 *  conflict, nor a board embed saving only what people entered (its ops all "state"). Pure. */
function editedBy(op, args, value) {
  if (!EDIT_OPS.has(op) || !value || value.ok === false || value.conflict || value.refused) return false
  return !(op === 'board.edit' && Array.isArray(args?.ops) && args.ops.length && args.ops.every(o => o?.op === 'state'))
}
/** Whether a sheet edit's answer says rows, columns or sorted cells moved: the comments on them moved too (sheets.py). */
const cellsMoved = value => [value, ...(value?.batch || [])].some(answer => answer?.moves?.length)
/** The open artifact's comments again, when it is `id` and has any: their places changed on the server. */
const reloadPins = (ctx, id) => { if (current()?.id === id && $comments.get().length) loadComments(ctx) }
function sawEdit(id, now = Date.now() / 1000) {
  if (!id) return
  seenEdits.set(id, now)
  const list = $list.get(), a = list.find(x => x.id === id)
  if (a && now - (a.updated || 0) >= SEEN_EVERY_S) $list.set(withSeen(list, false))
}
/** What an open artifact's "Updated" says: the latest edit this half saw, at once, even within SEEN_EVERY_S of
 *  the list's (SEEN_EVERY_S only throttles writes to the list). */
const shownUpdated = a => Math.max(a?.updated || 0, seenEdits.get(a?.id) || 0)
/** The list with each artifact's "updated" moved to the edit this half saw after it; `list` itself when none
 *  moves. From the server (`server`), an entry the list has caught up with goes. */
function withSeen(list, server = true) {
  if (!seenEdits.size) return list
  if (server) {
    const ids = new Set(list.map(a => a.id))
    for (const id of [...seenEdits.keys()]) if (!ids.has(id) || (list.find(a => a.id === id).updated || 0) >= seenEdits.get(id)) seenEdits.delete(id)
  }
  let moved = false
  const out = list.map(a => {
    const s = seenEdits.get(a.id)
    if (!s || (a.updated || 0) >= s) return a
    moved = true
    return { ...a, updated: s }
  })
  return moved ? out : list
}

/** `list` with each artifact equal (by JSON) to one in `old` replaced by that object; `old` itself when nothing
 *  changed at all. */
function reuseSame(list, old) {
  const was = new Map((old || []).map(a => [a.id, a]))
  let same = list.length === (old || []).length
  const out = list.map((a, i) => {
    const o = was.get(a.id)
    const keep = o && JSON.stringify(o) === JSON.stringify(a) ? o : a
    if (keep !== old[i]) same = false
    return keep
  })
  return same ? old : out
}

let listedIds = null // the ids the list had last time (a change reloads the trash)
async function loadTrash(ctx) {
  try {
    const r = await ctx.rest('/trash')
    const items = r.trash || []
    if (JSON.stringify(items) !== JSON.stringify($trash.get())) $trash.set(items)
    if (r.days) $trashDays.set(r.days)
  } catch {}
}

/** Move an artifact to the trash; true when it went. A refusal (a file of it is open elsewhere) is told. */
async function deleteArtifact(ctx, art) {
  try {
    await ctx.rest(`/artifacts/${enc(art.id)}`, { method: 'DELETE' })
  } catch (err) {
    toast(T('deleteFailed', art.title, errText(err)), 'error')
    return false
  }
  dropHtml(art.id) // the id may come back as another artifact
  return true
}

/** Restore one trashed copy by its entry name (two deletions of one id are two entries), then both lists. */
async function restoreFromTrash(ctx, item) {
  try {
    await ctx.rest('/trash/restore', { method: 'POST', body: { name: item.name } })
    if (item.id) dropHtml(item.id) // what the id showed meanwhile is not this copy
    toast(T('restored', item.title))
  } catch (err) {
    toast(errText(err), 'error') // e.g. the id is taken again: the server says so
  }
  await Promise.all([refresh(ctx), loadTrash(ctx)])
  if (!$trash.get().length) $trashOpen.set(false)
}

/** Delete one trashed copy for good by its entry name (the user's own act; the agent has no way to it). */
async function deleteFromTrash(ctx, item) {
  try {
    await ctx.rest('/trash/delete', { method: 'POST', body: { name: item.name } })
    if (item.id) setUnsent(ctx, item.id, null, null)
    toast(T('deletedForever', item.title))
  } catch (err) {
    toast(errText(err), 'error')
  }
  await loadTrash(ctx)
  if (!$trash.get().length) $trashOpen.set(false)
}

/** Show a folder (null: All); it also leaves the trash. */
function showFolder(f) {
  $trashOpen.set(false)
  $folder.set(f)
}

async function loadComments(ctx) {
  const a = current()
  if (!a) return
  try {
    const r = await ctx.rest(`/artifacts/${enc(a.id)}/comments`)
    const items = r.comments || []
    if (JSON.stringify(items) !== JSON.stringify($comments.get())) $comments.set(items)
  } catch {}
}

// The full page shows one artifact only when its route names it: `#/hermes-artifacts?artifact=<id>` (a card,
// a link, Copy link, ha_open) or a pinned artifact's own route. Plain `#/hermes-artifacts` (the sidebar
// row, the keybind, the palette, the redirected `/artifacts`) is always the gallery, whatever the tile beside
// a chat had selected. Back from an artifact is the gallery's history entry; a reload reopens the same one.
const pageHash = id => (id ? `${PAGE}?artifact=${enc(id)}` : PAGE)
const onPageRoute = () => { const p = window.location.hash.replace(/^#/, '').split('?')[0]; return p === PAGE || p.startsWith(`${PAGE}/`) }

/** The artifact the page's route names: undefined off the page, null for the gallery. */
function routeArtifact() {
  const [path, q = ''] = window.location.hash.replace(/^#/, '').split('?')
  const dec = s => { try { return decodeURIComponent(s) } catch { return null } }
  if (path.startsWith(`${PAGE}/pinned/`)) return dec(path.slice(PAGE.length + 8)) || null
  if (path !== PAGE && path !== `${PAGE}/`) return undefined
  const m = /(?:^|&)artifact=([^&]+)/.exec(q)
  return m ? dec(m[1]) : null
}

/** The part of it a link names (a slide's id: Copy link to slide), or null. */
function routePart() {
  const m = /[?&]part=([\w-]{1,64})(?:&|$)/.exec(window.location.hash)
  return m ? m[1] : null
}

/** An artifact on the full page: its own route (a history entry: back is the gallery). */
function openOnPage(ctx, id) {
  openArtifact(ctx, id)
  host.navigate(pageHash(id))
}

/** On the full page: the artifact by its route; in the tile beside a chat: in place. */
const openHere = (ctx, id) => (onPageRoute() ? openOnPage(ctx, id) : openArtifact(ctx, id))

function openArtifact(ctx, id) {
  if ($selected.get() !== id) {
    putDraftsAway($selected.get())
    takeDraftsBack(id)
  }
  $selected.set(id)
  $shown.set(null)
  $page.set(null)
  $comments.set([])
  $picking.set(false)
  ctx.storage.set('last', id)
  ctx.rest(`/artifacts/${enc(id)}/meta`, { method: 'POST', body: { opened: true } }).catch(() => {})
  $nonce.set($nonce.get() + 1)
  loadComments(ctx)
}

async function openVersion(ctx, id, version) {
  if ($selected.get() !== id) openHere(ctx, id)
  await refresh(ctx)
  if ($selected.get() === id && current()?.versions?.includes(version)) $shown.set(version)
}

/** ✕ on the full page: the gallery. */
function closeOnPage() {
  $chat.set('off')
  closeArtifact()
  if (routeArtifact()) host.navigate(PAGE)
}

function closeArtifact() {
  // The gallery it goes back to shows the edits seen meanwhile at once, not the list's time until the next poll.
  const list = $list.get(), seen = withSeen(list, false)
  if (seen !== list) $list.set(seen)
  putDraftsAway($selected.get())
  $selected.set(null)
  $picking.set(false)
}

/** A short note to the person: Hermes' own toast (host.notify: its stack and its look, wherever the plugin's
 *  UI is: the full page, the pane beside a chat, expanded). A Desktop without it gets the plugin's own, drawn in
 *  the page and in the pane (Toast). kind: info | success | error (an error stays a while, not until closed);
 *  ms: how long it stays (a frame's note may say), else Hermes' default. action: {label, onClick}, its button
 *  (Hermes' toast only). */
function toast(msg, kind = 'info', ms = null, action = null) {
  const text = String(msg ?? '')
  if (!text) return
  if (typeof host.notify === 'function') {
    try {
      host.notify({ kind, message: text, ...(ms ? { durationMs: ms } : kind === 'error' ? { durationMs: 8000 } : {}), ...(action ? { action } : {}) })
      return
    } catch {} // the plugin's own below
  }
  $toast.set(text)
  setTimeout(() => $toast.get() === text && $toast.set(null), 2600)
}

// A fetch that got no answer, in the words browsers and the host use for it (the whole message, nothing more).
const OFFLINE = /^(?:typeerror:\s*)?(?:failed to fetch|load failed|networkerror when attempting to fetch resource\.?|network ?error|net::err_[a-z_]+|(?:connect )?econn[a-z]+\b.*|not connected\b.*|(?:the )?(?:operation|request|signal) timed out\.?|timed out|timeout)$/i

/** What went wrong, as a sentence the person can act on (EN/HU): a request or host failure never shows as a
 *  bare code. `503: {"detail":"storage_unavailable"}` and the like are read for their detail; a known code
 *  gets its own sentence, any other bare code (one word, no spaces) the general one. A message that is
 *  already a sentence (the plugin's server says what to do) is kept. "Offline" only for a request that got no
 *  answer at all (no status, the fetch's own words): a server's "query timed out after 30 s" is its sentence. */
function errText(err) {
  // Electron puts its own words before an error that crossed from its main process
  let m = String(err?.message ?? err ?? '').trim().replace(/^Error invoking remote method '[^']*':\s*(?:\w*Error:\s*)?/, '')
  const answered = /^\d{3}:/.test(m)
  const j = /^\d{3}:\s*(\{[\s\S]*\})$/.exec(m)
  if (j) {
    try { m = String(JSON.parse(j[1])?.detail ?? m).trim() } catch {}
  }
  m = m.replace(/^\d{3}:\s*/, '').trim()
  if (/storage_unavailable|database is locked|disk i\/o/i.test(m)) return tr('errStorage')
  if (/runtime_draining|draining/i.test(m)) return tr('errDraining')
  if (!answered && (err?.name === 'AbortError' || err?.name === 'TimeoutError' || OFFLINE.test(m))) return tr('errOffline')
  if (!m || !/\s/.test(m)) return tr('errGeneric')
  return m
}

// A document's frame loads a small page, which asks for the document by its id and writes it into itself. As its own
// data: URL each loaded five to seven times slower (a card's 0.8 MB: 650 ms, so 110), and Chromium loads nothing from
// a URL over 2 MB (url::kMaxURLChars), without a word.
const DOCUMENTS_KEPT = 40
const documents = new Map() // id -> { html, url }, the last asked for at the end
const DOCUMENT_ID = 'DOCUMENT_ID' // stands in the small page (assets/document.html) for the document's id
let framePage = null
/** The small page, from the plugin's server, once per window; null when it has none to give (one before 0.21). */
function fetchFramePage(ctx) {
  framePage ??= ctx.rest('/document-frame').then(answer => {
    if (typeof answer?.html !== 'string' || !answer.html.includes(DOCUMENT_ID)) throw new Error('no document frame')
    return answer.html
  }).catch(() => { framePage = null; return null })
  return framePage
}
/** The address of a frame that shows html: the small page's, else the document's own (slower, none over 2 MB). */
function documentUrl(html, page) {
  if (!page) return toDataUrl(html)
  const id = crypto.randomUUID() // not to be guessed: any artifact's page can post a message here
  const url = toDataUrl(page.replace(DOCUMENT_ID, id))
  documents.set(id, { html, url })
  dropUnusedDocuments(id)
  return url
}
/** Whether the frame at url asks for its document: its own load then says nothing of the document's. */
const asksForDocument = url => [...documents.values()].some(kept => kept.url === url)
/** UTF-8 safe base64 for a data: URL (chunked, so large pages do not hit the argument limit). */
function toDataUrl(html) {
  const bytes = new TextEncoder().encode(html)
  let binary = ''
  for (let i = 0; i < bytes.length; i += 0x8000) binary += String.fromCharCode.apply(null, bytes.subarray(i, i + 0x8000))
  return `data:text/html;charset=utf-8;base64,${btoa(binary)}`
}
/** The oldest go, never one a frame still shows (it asks again whenever it loads again) or htmlCache still hands out. */
function dropUnusedDocuments(newest) {
  if (documents.size <= DOCUMENTS_KEPT) return
  const used = new Set(Array.from(document.querySelectorAll('iframe'), frame => frame.getAttribute('src')))
  htmlCache.forEach(entry => used.add(entry.url))
  for (const [id, { url }] of documents) {
    if (documents.size <= DOCUMENTS_KEPT) return
    if (id !== newest && !used.has(url)) documents.delete(id)
  }
}
function giveDocument(event) {
  const id = event.data?.__hermes_document_wanted
  const wanted = documents.get(id)
  if (!wanted) return
  documents.delete(id)
  documents.set(id, wanted)
  event.source?.postMessage({ __hermes_document: wanted.html }, '*')
}

// Rendered HTML per (id, version, what the document carries of its meta, page, thumb): a version's files never
// change, but its document also carries the title and the stored preview picture, so those are in the key
// (htmlStamp); a rename, a delete and a reused id drop the id's entries (dropHtml). Else a plain LRU.
const htmlCache = new Map()
const htmlStamp = art => JSON.stringify([art?.updated ?? null, art?.title ?? '', Boolean(art?.preview)])
function dropHtml(id) {
  htmlCache.forEach((_, k) => k.startsWith(`${id}:`) && htmlCache.delete(k))
}
let hostLang = 'en' // set from the plugin's i18n (the app's active language)
/** A card preview has no host behind its bridge, so it gets Hermes' theme written into its page as a meta tag
 *  (read by the kit at start), and a hermes-thumb meta the bridge reads (a card: its offline rejections stay out
 *  of the console, a page's timers stop after its load). Both go right after <head>, before the bridge. */
function withTheme(html, theme) {
  const json = JSON.stringify(theme).replace(/</g, '\\u003c')
  // <meta>s (no script: the page's own scripts stay the only ones), on the line of <head> (no line moves).
  const attr = json.replace(/&/g, '&amp;').replace(/"/g, '&quot;')
  const tag = `<meta name="hermes-thumb" content="1"><meta name="hermes-theme" content="${attr}">`
  const at = html.search(/<head[^>]*>/i)
  if (at < 0) return tag + html
  const end = html.indexOf('>', at) + 1
  return html.slice(0, end) + tag + html.slice(end)
}

/** The resolved theme for card previews, read once per task: the cards coming into view together share
 *  one read instead of each forcing a style recalculation. */
const $thumbRevision = atom(0)
let thumbTheme = null
function themeForThumbs() {
  if (!thumbTheme) {
    thumbTheme = { mode: hostMode(), vars: hostTheme() }
    later(CTX, () => { thumbTheme = null }, 0)
  }
  return thumbTheme
}

function fetchHtml(ctx, id, v, { page = null, thumb = false, stamp = '' } = {}) {
  const theme = thumb ? themeForThumbs() : null
  const key = `${id}:${v}:${stamp}:${page || ''}:${thumb ? 1 : 0}:${hostLang}` + (theme ? `:${JSON.stringify(theme)}` : '')
  if (htmlCache.has(key)) {
    const hit = htmlCache.get(key)
    htmlCache.delete(key)
    htmlCache.set(key, hit)
    return hit
  }
  const q = `v=${v}` + (page ? `&page=${enc(page)}` : '') + (thumb ? '&thumb=true' : '') + `&lang=${enc(hostLang)}`
  const p = Promise.all([fetchDocument(ctx, `/artifacts/${enc(id)}/html?${q}`), fetchFramePage(ctx)])
    .then(async ([html, page]) => (p.url = documentUrl(theme ? withTheme(html, theme) : html, page || await fetchFramePage(ctx)))) // a chance failure: asked once more
  p.catch(() => htmlCache.delete(key))
  htmlCache.set(key, p)
  while (htmlCache.size > 40) htmlCache.delete(htmlCache.keys().next().value)
  return p
}

// A typed artifact's document is its type's runtime (the "shell", 250-560 KB, the same for every artifact of
// the type) around a small content tag. Asked with split=1, the server answers the content and the shell's
// hash; the shell is fetched once per hash (GET shells/<hash>) and kept here. A page, or a server before
// 0.20, answers the whole html as before; a shell the server no longer knows (404) means asking again
// without split.
const shellCache = new Map()
function fetchShell(ctx, hash) {
  if (shellCache.has(hash)) {
    const hit = shellCache.get(hash)
    shellCache.delete(hash)
    shellCache.set(hash, hit)
    return hit
  }
  const p = ctx.rest(`/shells/${enc(hash)}`)
  p.catch(() => shellCache.delete(hash))
  shellCache.set(hash, p)
  while (shellCache.size > 12) shellCache.delete(shellCache.keys().next().value)
  return p
}
async function fetchDocument(ctx, path) {
  const r = await ctx.rest(`${path}&split=1`)
  if (typeof r.html === 'string') return r.html
  if (typeof r.shell !== 'string' || typeof r.content !== 'string') throw new Error('bad html answer')
  const s = await fetchShell(ctx, r.shell).catch(() => null)
  if (typeof s?.head === 'string' && typeof s.tail === 'string') return s.head + r.content + s.tail
  shellCache.delete(r.shell)
  return (await ctx.rest(path)).html
}

// The picture a page stored of a version (a model's view), per id:version: a card shows it instead of a frame.
const previewCache = new Map()
function fetchPreview(ctx, id, v) {
  const key = `${id}:${v}`
  if (previewCache.has(key)) return previewCache.get(key)
  const p = ctx.rest(`/artifacts/${enc(id)}/preview?v=${v}`).then(r => r.data)
  p.catch(() => previewCache.delete(key))
  previewCache.set(key, p)
  while (previewCache.size > 60) previewCache.delete(previewCache.keys().next().value)
  return p
}

// The vendored libraries a page asks for (bridge op `vendor`: three.bundle.js is about 1 MB), fetched once per
// name and plugin version for this Desktop: every model opened after the first takes it from here. A failed
// fetch is not kept.
const vendorCache = new Map()
function fetchVendor(ctx, name) {
  // The server serves the files: its version (when it says) and this half's, so an update loads them anew.
  const key = `${$server.get()?.loaded || ''}:${PLUGIN_VERSION}:${name}`
  if (vendorCache.has(key)) return vendorCache.get(key)
  const p = ctx.rest(`/vendor/${enc(name)}`)
  p.catch(() => vendorCache.delete(key))
  vendorCache.set(key, p)
  while (vendorCache.size > 8) vendorCache.delete(vendorCache.keys().next().value)
  return p
}

// Thumbnails load a few at a time (THUMB_LOADS in flight: a slot is the fetch AND its frame's load), so opening
// the gallery never fires dozens of requests at once. Only cards in or near the window ask at all. A card's
// data: frame loads in ~50-150 ms, so a cold gallery's first screen still fills quickly: 8 cards took
// ~460 ms one after another, never more than 3 html requests open (acceptance round 4).
const thumbQueue = []
let thumbActive = 0
function queueThumb(job) {
  return new Promise((resolve, reject) => {
    thumbQueue.push({ job, resolve, reject })
    pumpThumbs()
  })
}
function pumpThumbs() {
  while (thumbActive < THUMB_LOADS && thumbQueue.length) {
    const { job, resolve, reject } = thumbQueue.shift()
    thumbActive++
    job()
      .then(resolve, reject)
      .finally(() => {
        thumbActive--
        pumpThumbs()
      })
  }
}

/** A message for the chat: {text, ref} (STRINGS' *Msg) or plain text. Its ref waits on the server under
 *  its text (chatNote) and reaches the model only (the pre_llm_call hook): the bubble is the sentence.
 *  `session`: the chat it goes into (the stored session id, the one the hook gets), so the same sentence in
 *  another chat does not take it; null when not known yet (a draft: the first chat to send it takes it). */
async function chatNote(msg, session) {
  const { text, ref } = typeof msg === 'string' ? { text: msg, ref: null } : msg
  if (ref && CTX) await CTX.rest('/chat-note', { method: 'POST', body: { text, ref, session: session || '' } }).catch(() => null)
  return text
}

/** Into the chat without leaving this page: gateway prompt.submit (the chat shows it as the user's
 *  message), only on a user gesture; otherwise the composer draft. `about` ({words, target}): what its running card
 *  over the artifact says, where that is not the message itself. A send that failed may still have arrived: it is
 *  never sent again, here or to another chat, but put in that chat's composer for the person to decide. */
async function toChat(msg, gesture, art, about = null) {
  let own = null
  // The artifact's own chat first (a comment goes into the conversation the artifact is from).
  if (gesture && art && CTX) {
    try { own = await ensureChat(art) } catch {} // no chat of its own to be had: the one in front
  }
  if (own) {
    const text = await chatNote(msg, own.stored)
    const ask = await beginAsk(art, own.runtime, about || { words: text })
    try {
      // Hermes busy with something else in that chat: this one waits its turn, it stops nothing
      await host.request('prompt.submit', { session_id: own.runtime, text, queued: true })
      $chatPing.set($chatPing.get() + 1)
      return own.created ? 'submitted-new' : 'submitted'
    } catch {
      setAsks(art.id, asksOf(art.id).filter(a => a.id !== ask.id))
      toast(T('sendUnsure'), 'error')
    }
  }
  const sid = own ? own.stored : host.state.focusedSessionId.get() || host.state.activeSessionId.get()
  // The focused chat's stored id; the active one's is not known here (its note is then the draft's kind).
  const stored = own ? own.stored : (host.state.focusedSessionId.get() && host.state.focusedStoredSessionId?.get?.()) || null
  if (gesture && sid && !own) {
    const text = await chatNote(msg, stored)
    try {
      await host.request('prompt.submit', { session_id: sid, text })
      return 'submitted'
    } catch {
      toast(T('sendUnsure'), 'error')
    }
  }
  // A draft's note once the draft is in (none left behind for a draft that did not go in).
  const plain = typeof msg === 'string' ? msg : msg.text
  if (await host.composer.setDraft(sid || null, plain).catch(() => false)) return (await chatNote(msg, stored), 'draft')
  const chat = own?.stored || art?.session
  if (chat) {
    try {
      await host.openSession(chat)
      for (let i = 0; i < 20; i++) {
        await new Promise(r => setTimeout(r, 150))
        if (await host.composer.setDraft(chat, plain).catch(() => false)) return (await chatNote(msg, chat), 'draft')
      }
    } catch {}
  }
  return 'none'
}

// ---------------------------------------------------------------- Ask Hermes: requests, their run, Stop and Undo
/** The requests sent about each artifact in this run of the app: artifact id -> oldest first. Each: {id, aid,
 *  runtime (its chat), words, target {label, selector, kept, near} | null, state (queued | running | done | stopped |
 *  failed | undone), reply, step, mark (what Undo goes back to: asks.py), left (parts Undo could not take away), seen}. */
const $asks = atom({})
const $askBox = atom(null) // the composer over an artifact: {aid, target, data, args (a sheet's or a board's own request), text}
const $pointing = atom(false) // the next pick is what the request is about, not a comment's place
const $askButton = atom(true) // the round button over a free-form page (title menu › View)
const ASKS_KEPT = 30, ASK_REPLY_MAX = 4000, ASK_SETTLE_MS = 2000
let askCount = 0
const askGoing = ask => ask.state === 'queued' || ask.state === 'running'
const asksOf = aid => $asks.get()[aid] || []
const setAsks = (aid, list) => $asks.set({ ...$asks.get(), [aid]: list })
const updateAsk = (ask, change) => setAsks(ask.aid, asksOf(ask.aid).map(a => (a.id === ask.id ? { ...a, ...change } : a)))
const goingIn = runtime => Object.values($asks.get()).flat().find(a => a.runtime === runtime && askGoing(a)) || null

/** A request is on its way into the chat: the state it can be taken back to is marked first. */
async function beginAsk(art, runtime, about) {
  const mark = await CTX.rest(`/artifacts/${enc(art.id)}/ask`, { method: 'POST', body: {} }).catch(() => null)
  const ask = { id: ++askCount, aid: art.id, runtime, words: String(about.words), target: about.target || null, state: 'queued', reply: '', step: null, mark, left: [], seen: false }
  setAsks(art.id, [...asksOf(art.id).map(a => (askGoing(a) ? a : { ...a, seen: true })), ask].slice(-ASKS_KEPT))
  return ask
}
/** Hermes' reply as the card shows it: without the line that draws the artifact's card in the chat. */
const askReply = text => String(text || '').replace(/^\s*::artifact\{[^}\n]*\}\s*$/gm, '').trim().slice(0, ASK_REPLY_MAX)

function onAskEvent(ev) {
  const ask = goingIn(ev?.session_id)
  if (!ask) return
  const payload = payloadOf(ev)
  if (ev.type === 'message.start') return updateAsk(ask, { state: 'running', step: null })
  if (ask.state !== 'running') return // the turn before it, still going
  if (ev.type === 'message.delta') return updateAsk(ask, { reply: (ask.reply + String(payload.text ?? '')).slice(-ASK_REPLY_MAX), step: null })
  if (ev.type === 'tool.start') return updateAsk(ask, { reply: '', step: toolStep(calledTool(payload).name) })
  if (ev.type !== 'message.complete') return
  updateAsk(ask, { state: payload.status === 'interrupted' ? 'stopped' : payload.status === 'error' ? 'failed' : 'done', reply: askReply(payload.text || ask.reply), step: null })
  refresh(CTX)
}
/** Follows the chats' turns for the requests above. Returns its disposer. */
function watchAsks(ctx) {
  $askButton.set(ctx.storage.get('askButton') !== false)
  for (const type of ['message.start', 'message.delta', 'message.complete', 'tool.start']) ctx.onEvent(type, onAskEvent)
  const offPick = $picking.listen(on => { if (!on) $pointing.set(false) })
  // A turn that ended without saying so (the gateway restarted): its card does not wait for ever.
  const offBusy = host.state?.busyBySession?.listen?.(busy => {
    for (const ask of Object.values($asks.get()).flat()) {
      if (ask.state !== 'running' || busy?.[ask.runtime]) continue
      later(ctx, () => { const now = asksOf(ask.aid).find(a => a.id === ask.id); if (now?.state === 'running' && !host.state.busyBySession.get()?.[ask.runtime]) updateAsk(now, { state: 'done', step: null }) }, ASK_SETTLE_MS)
    }
  })
  return () => { offPick(); offBusy?.() }
}
/** What a page's own request says on its card: its words, and the part it names. */
function askedAbout(a) {
  const words = String(a?.text || '').trim(), label = String(a?.range || a?.selection || '').replace(/\s+/g, ' ').trim().slice(0, 60)
  return words ? { words, target: label ? { label } : null } : null
}
/** The questions written and not sent yet: {artifact id: words}. */
const askDrafts = () => CTX.storage.get('askDrafts') || {}
const keepAskDraft = (aid, words) => CTX.storage.set('askDrafts', { ...askDrafts(), [aid]: words || undefined })
// Words typed in a page and not saved yet (hermes.unsent): kept in this window's store for as long as they wait, since a
// window that closes ends before a save begun then. What is left there is saved when its artifact is opened again, by the
// page's own calls: the gateway makes each once (its cid, its session's save) and never over a newer edit of Hermes'.
// {artifact id: {"<window>.<frame>": {calls (JSON), at} or, once the gateway would not take them, {left: words, at}}}
const WINDOW_ID = Math.random().toString(36).slice(2, 10)
const WINDOW_LOCK = 'hermes-artifacts-window-'
const UNSENT_DAYS = 30 // then dropped, as those of an artifact deleted for good
const UNSENT_WAIT_MS = 4000 // the longest a page's opening waits for that save
const UNSENT_OPS = new Set(['save', 'doc.edit', 'sheet.edit', 'board.edit'])
const typingFrames = new Set() // this window's frames whose page may still save its own
let unsentFrames = 0
const allUnsent = ctx => ctx.storage.get('unsent', null) || {}
/** Keeps entry for a frame's page, or takes it away (null; holder null: all of the artifact's). */
function setUnsent(ctx, aid, holder, entry) {
  const oldest = Date.now() - UNSENT_DAYS * 86400000, all = {}
  for (const [id, held] of Object.entries(allUnsent(ctx))) {
    const kept = Object.entries(held).filter(([name, e]) => e.at > oldest && !(id === aid && (name === holder || holder === null)))
    if (kept.length) all[id] = Object.fromEntries(kept)
  }
  if (entry) all[aid] = { ...all[aid], [holder]: { ...entry, at: Date.now() } }
  if (Object.keys(all).length || !ctx.storage.remove) ctx.storage.set('unsent', all)
  else ctx.storage.remove('unsent')
}
const UNSENT_MAX = 510000 // a page holds up to 500 000 characters (bridge.js), and its numbers come on top
/** A page's JSON as the saves it may leave here, or null. */
function heldCalls(calls) {
  let list = null
  try { list = calls.length <= UNSENT_MAX ? JSON.parse(calls) : null } catch {}
  const isSave = c => UNSENT_OPS.has(c?.op) && Boolean(c.args) && typeof c.args === 'object' && (c.op !== 'save' || (Boolean(c.args.files) && typeof c.args.files === 'object'))
  return Array.isArray(list) && list.length <= 20 && list.every(isSave) ? list : null
}
/** What a frame's page says waits now (calls: JSON, '' when all is saved). */
function holdUnsent(ctx, rec, calls) {
  if (typeof calls !== 'string' || (!calls && !rec.holder)) return
  if (calls && !navigator.userActivation?.hasBeenActive) return // as a save: only what a person did
  rec.holder = rec.holder || `${WINDOW_ID}.${++unsentFrames}`
  if (rec.dead && !typingFrames.has(rec.holder)) return
  typingFrames.add(rec.holder)
  setUnsent(ctx, rec.aid, rec.holder, heldCalls(calls)?.length ? { calls } : null)
}
/** The windows of Hermes that are open now (each holds a lock of its name for as long as it lives). */
async function openWindows() {
  const locks = await navigator.locks?.query?.().catch(() => null)
  return new Set((locks?.held || []).map(lock => lock.name.startsWith(WINDOW_LOCK) ? lock.name.slice(WINDOW_LOCK.length) : ''))
}
/** Whether the gateway left out part of an edit (Hermes had changed it since, or it is gone). */
const leftOut = value => value?.ok === false ? !value.kept : (value?.batch || []).some(a => a.refused || a.conflict || a.ok === false || Object.keys(a.left || {}).length > 0)
/** The words in a page's calls, to copy. */
function wordsIn(part) {
  if (typeof part === 'string') return [part]
  if (!part || typeof part !== 'object') return []
  if (Array.isArray(part)) return part.flatMap(wordsIn)
  return ['entries', 'ops', 'items', 'values', 'rows', 'text', 'md', 'label'].flatMap(key => wordsIn(part[key]))
}
/** Saves what pages that are gone left of this artifact. No answer from the gateway: kept for the next opening. */
async function saveUnsent(ctx, aid, title) {
  const open = await openWindows()
  entries: for (const [holder, entry] of Object.entries(allUnsent(ctx)[aid] || {}).sort((a, b) => a[1].at - b[1].at)) {
    const [win] = holder.split('.')
    if (win === WINDOW_ID ? typingFrames.has(holder) : open.has(win)) continue // its page saves them itself
    let left = entry.left || ''
    if (!left) {
      const lost = []
      for (const { op, args } of heldCalls(String(entry.calls)) || []) {
        if (!UNSENT_OPS.has(op) || restores(op, args)) continue
        let value
        try { value = await postOp(ctx, aid, op, op === 'save' ? { ...args, late: true } : args) } catch (err) {
          const said = String(err?.message ?? err)
          if (!/^\d{3}:/.test(said)) return // no answer at all: the others would get none either
          if (!/^(400|413|422):/.test(said)) continue entries // kept for the next opening
          value = { ok: false }
        }
        if (leftOut(value)) lost.push(...wordsIn(op === 'save' ? Object.values(args.files) : args.ops))
        else if (editedBy(op, args, value)) sawEdit(aid)
        if (value?.kept || value?.merged) sayLanded(ctx, { aid, landed: { title, kept: value.kept } })
      }
      left = lost.join('\n').trim()
      setUnsent(ctx, aid, holder, left ? { left } : null)
      await refresh(ctx)
    }
    if (left) toast(noteText(title, tr('wordsLeft')), 'warning', 15000, { label: tr('wordsLeftCopy'), onClick: () => { copyText(left); setUnsent(ctx, aid, holder, null) } })
  }
}
/** The composer over the artifact, opened by its page (hermes.askHere) or the round button. */
function openAsk(aid, a = {}) {
  const label = String(a.label || '').trim().slice(0, 120), data = a.data == null ? '' : JSON.stringify(a.data)
  const text = String(askDrafts()[aid] || '') // only what the person wrote here: words of the page's own would go as theirs at an Enter
  $askBox.set({ aid, target: label ? { label, selector: String(a.selector || '').slice(0, 500) } : null, data: data.length > 2 ? data : null,
    args: a.data && typeof a.data === 'object' ? a.data : null, text })
}
/** A sheet's or a board's request goes by its own op (kept in the inbox) and its own message: the cells or items it is about. */
const ASK_FIELDS = { doc: ['kind', 'tab', 'blocks', 'selection', 'target'], sheet: ['about', 'sheet', 'tab', 'range', 'selection'], board: ['ids', 'selected'] }
/** What goes along with a request about an artifact of this type; what is empty, and anything else a page adds, is left out. */
const askFields = (type, a) => Object.fromEntries(ASK_FIELDS[type].filter(key => a?.[key] != null && a[key].length !== 0).map(key => [key, a[key]]))
/** Whether the composer's request goes by its type's own op (LIVE_ASK_MSG), not as a plain message. */
const byOwnOp = (art, box) => Boolean(LIVE_ASK_MSG[art.type] && box.args && (art.type !== 'doc' || box.args.blocks))
const LIVE_ASK_MSG = { sheet: 'sheetAskMsg', board: 'boardAskMsg', doc: 'docEditMsg' }
/** The composer's request as the chat gets it. args: {about (said before the words), ...the op's own}. */
async function askMessage(ctx, art, box, words) {
  if (!byOwnOp(art, box)) return T('askHereMsg', art, box.target, box.data, words)
  const { about, ...args } = askFields(art.type, box.args)
  args.text = about ? `${about}: ${words}` : words
  const kept = await ctx.rest(`/artifacts/${enc(art.id)}/op`, { method: 'POST', body: { op: `${art.type}.ask`, args } })
  return T(LIVE_ASK_MSG[art.type], art.title, art.id, args, kept.id)
}
const stopAsk = ask => host.request('session.interrupt', { session_id: ask.runtime }).catch(e => toast(errText(e), 'error'))
async function undoAsk(ctx, ask) {
  try {
    const r = await ctx.rest(`/artifacts/${enc(ask.aid)}/ask/undo`, { method: 'POST', body: ask.mark })
    if (!r.changed && !r.left.length) return toast(tr('askNothing'))
    updateAsk(ask, { state: 'undone', left: r.left })
    refresh(ctx)
  } catch (e) {
    toast(/\bchanged since\b/.test(String(e?.message || e)) ? tr('askChanged') : errText(e), 'error')
  }
}

/** Hands a file to the browser's download and says so in a toast ("Saved <name>", or why it could not).
 *  Returns whether it went. */
function saveFile(name, content, type) {
  const safe = String(name || 'download').replace(/[\\/:*?"<>|]+/g, '_')
  const ext = (/\.[A-Za-z0-9]{1,8}$/.exec(safe) || [''])[0] // a long name is cut before its extension, not through it
  const file = safe.length > 120 ? safe.slice(0, 120 - ext.length) + ext : safe
  try {
    const blob = content instanceof Blob && content.type ? content : new Blob([content], { type: type || 'application/octet-stream' })
    const url = URL.createObjectURL(blob)
    const a = document.createElement('a')
    a.href = url
    a.download = file
    document.body.appendChild(a)
    a.click()
    a.remove()
    setTimeout(() => URL.revokeObjectURL(url), 4000)
  } catch (err) {
    toast(tr('saveFailed', file, String(err?.message || err)), 'error')
    return false
  }
  toast(tr('saved', file), 'success')
  return true
}

function ago(ts) {
  if (!ts) return ''
  const s = Math.max(0, Date.now() / 1000 - ts)
  if (s < 60) return 'now'
  if (s < 3600) return `${Math.floor(s / 60)}m`
  if (s < 86400) return `${Math.floor(s / 3600)}h`
  return dateText(ts)
}

/** One shared clock for the ages shown ("now", "3m", "2h": the gallery's cards and rows, the trash, the
 *  comments): one timer for all of them, every AGE_TICK_MS, only while one is mounted and the page is in sight
 *  (paused while hidden, ticking at once when it is back), gone with the last one and on dispose. Each age is
 *  its own component (Ago), so a memo'd card around it never keeps it from ticking. An age is always read from
 *  the real time as it draws (one just mounted too); the clock only asks each to look again, and one draws
 *  again only when its words changed: a label is at most AGE_TICK_MS behind a minute's turn. */
const AGE_TICK_MS = 5000
const clock = {
  subs: new Set(), timer: null, watching: false,
  tick() { clock.subs.forEach(fn => fn()) },
  sync() {
    const any = clock.subs.size > 0, run = any && !document.hidden
    if (run && !clock.timer) clock.timer = setInterval(clock.tick, AGE_TICK_MS)
    if (!run && clock.timer) { clearInterval(clock.timer); clock.timer = null }
    if (any !== clock.watching) {
      clock.watching = any
      if (any) document.addEventListener('visibilitychange', clock.seen)
      else document.removeEventListener('visibilitychange', clock.seen)
    }
  },
  seen() { if (!document.hidden && !clock.timer) clock.tick(); clock.sync() },
  stop() { clock.subs.clear(); clock.sync() }
}
function Ago({ ts, fmt = null }) {
  const [, setN] = useState(0)
  const s = ago(ts)
  const seen = useRef({ ts, s })
  seen.current = { ts, s }
  useEffect(() => {
    const fn = () => { if (ago(seen.current.ts) !== seen.current.s) setN(n => n + 1) }
    clock.subs.add(fn)
    clock.sync()
    return () => { clock.subs.delete(fn); clock.sync() }
  }, [])
  return s && fmt ? fmt(s) : s
}

/** A date (epoch seconds) as this whole half writes one: the month's short name and the day, with the time when
 *  asked, in Hermes' UI language (never the system's), the shape the type pages' histories use (kit.locale()). */
const dateFmts = new Map()
function dateText(ts, time = false) {
  const lang = tr('lang') === 'hu' ? 'hu' : 'en'
  const key = `${lang}:${time ? 1 : 0}`
  if (!dateFmts.has(key)) {
    dateFmts.set(key, new Intl.DateTimeFormat(lang, { month: 'short', day: 'numeric', ...(time ? { hour: '2-digit', minute: '2-digit' } : {}) }))
  }
  return dateFmts.get(key).format(new Date(ts * 1000))
}

// ---------------------------------------------------------------- look

const C = {
  bg: 'var(--background)',
  fg: 'var(--ui-text-primary, var(--foreground))',
  text2: 'var(--ui-text-secondary)',
  // The quiet ink of meta text (types, times, counts): Hermes' 64% ink (--conversation-scaffold-text, its
  // tone between secondary and tertiary). Its tertiary (54%) is about 3.4:1 on a light skin's card, under the
  // 4.5:1 small text needs; this one keeps 4.5:1 in Hermes' own light and dark skins.
  text3: 'var(--conversation-scaffold-text, var(--ui-text-secondary))',
  text4: 'var(--ui-text-quaternary)',
  line: 'var(--ui-stroke-secondary)',
  hover: 'var(--chrome-action-hover)',
  // Everything from Hermes' theme (a skin changes it all): surfaces, accent, font, radius scale.
  card: 'var(--ui-bg-card, color-mix(in srgb, var(--foreground) 5%, var(--background)))',
  pop: 'var(--ui-bg-elevated, var(--background))', // menus, tooltips, dialogs
  input: 'transparent', // not --ui-bg-input: it stays near-white in dark skins
  rowHover: 'var(--ui-row-hover-background, var(--chrome-action-hover))',
  hair: 'var(--ui-stroke-tertiary, var(--ui-stroke-secondary))',
  danger: 'var(--dt-destructive)', // core's text-destructive (Delete in menus); set by every skin
  accent: 'var(--ui-accent, var(--foreground))',
  // Ink on an accent fill: the theme computes it for --ui-accent (= midground); primary-foreground before a skin applies.
  onAccent: 'var(--dt-midground-foreground, var(--dt-primary-foreground))',
  accentBg: 'color-mix(in srgb, var(--ui-accent, var(--foreground)) 16%, var(--background))',
  // Hermes' radius scale. Its --radius-sm/md/lg/xl are Tailwind `@theme inline` tokens: compiled into the
  // classes, never defined on :root, so var(--radius-sm) is always its fallback. What Hermes does define on
  // :root is --radius-scalar (a skin may change it); the scale is that times the same rem steps as its
  // styles.css (sm 0.5, md 0.625, lg 0.75, xl 1).
  rSm: 'calc(var(--radius-scalar, 0.2) * 0.5rem)', // menu rows, inputs
  rMd: 'calc(var(--radius-scalar, 0.2) * 0.625rem)', // rows (core rounded-md)
  rLg: 'calc(var(--radius-scalar, 0.2) * 0.75rem)', // menus, tooltips (core menuSurfaceClass: rounded-lg)
  rXl: 'calc(var(--radius-scalar, 0.2) * 1rem)', // cards, dialogs
  shadowPop: 'var(--shadow-md)', // core menus and popovers
  shadowModal: 'var(--shadow-nous)' // core dialogs (--shadow-lg is not shipped)
}
// Hermes' own control classes (shipped in its CSS; a runtime plugin can use only those). FOCUS is the ring of
// its Button (components/ui/button.tsx): no outline, a 3px ring of the theme's --dt-ring at 50% on
// :focus-visible. ICON_BTN is its icon buttons' radius (size icon / icon-sm / icon-titlebar: rounded-[4px],
// not on the scalar). Inline styles must not set outline or boxShadow on a control that wears FOCUS (an
// inline box-shadow would hide the ring): a shadow goes through SHADOW (core's shadow-md, composed with it).
const FOCUS = 'focus-visible:outline-hidden focus-visible:ring-[0.1875rem] focus-visible:ring-ring/50'
const ICON_BTN = `rounded-[4px] ${FOCUS}`
const TEXT_BTN = `rounded-[2.5px] ${FOCUS}` // its text buttons and inputs (buttonVariants, controlVariants)
// Its inputs (components/ui/control.ts): the shared desktop-input-chrome (its fill, border and the focus border
// of the theme's ring colour), 2.5px. An input wearing it sets only the border's width and style inline.
const INPUT = 'desktop-input-chrome rounded-[2.5px] outline-none'
// Its menu rows (components/ui/menu.ts menuItemClass + menuItemFocusClass): no outline, the row lit on focus.
// Its pills (reactions, tags): fully round, the focus ring.
const PILL = `rounded-full ${FOCUS}`
const MENU_ROW = 'bg-transparent focus-visible:outline-hidden focus:bg-(--ui-control-active-background)'
const SHADOW = 'shadow-md'
// Shipped core classes where core has no variable: the dialog/sheet scrim, and the media (video) backdrop.
const SCRIM = 'bg-black/22'
const MEDIA_BACKDROP = 'bg-black'
const TOP_LAYER = { position: 'fixed', inset: 0, display: 'flex', width: '100vw', height: '100vh', maxWidth: 'none', maxHeight: 'none', margin: 0, padding: 0, border: 0, overflow: 'hidden', background: 'none' } // over what a browser gives a popover
const font = { fontFamily: 'var(--font-sans, inherit)' }
// --chrome-action-hover is translucent: layer it over the opaque background so nothing shows through.
const hoverFill = `linear-gradient(${C.hover}, ${C.hover}), ${C.bg}`

// Each type's icon (an ICONS name).
const TYPE_ICON = { page: 'page', dashboard: 'chart', slides: 'slides', doc: 'doc', sheet: 'sheet', board: 'board', design: 'palette',
  model: 'cube', 'design-system': 'swatch', motion: 'motion' }

// Hermes' own icons: each name here is the codicon Hermes Desktop draws its UI with, from the codicon font its
// stylesheet already gives the page (nothing copied; the type pages' frames get the kit's).
const ICONS = {
  swatch: 'library', page: 'browser', chart: 'graph', slides: 'device-desktop', doc: 'file-text', sheet: 'table', board: 'note',
  palette: 'symbol-color', cube: 'package', motion: 'play-circle', code: 'code', folder: 'folder', link: 'link', filter: 'filter',
  plus: 'add', search: 'search', sort: 'list-filter', grid: 'layout', list: 'list-flat', more: 'ellipsis', back: 'arrow-left',
  pin: 'pin', comment: 'comment', download: 'download', reload: 'refresh', trash: 'trash', close: 'close', chevron: 'chevron-down',
  next: 'chevron-right', popout: 'open-in-window', expand: 'screen-full', beside: 'split-horizontal', collapse: 'screen-normal',
  sparkle: 'sparkle', copy: 'copy', pencil: 'edit', history: 'history', data: 'database', check: 'check', down: 'arrow-down',
  enter: 'newline', eye: 'eye', eyeClosed: 'eye-closed', keyboard: 'keyboard', undo: 'discard', redo: 'redo', upload: 'cloud-upload', stop: 'debug-stop', up: 'chevron-up', send: 'arrow-up', target: 'inspect'
}

/** `size`: Hermes' 16 px in rows and menus; its bars pass its titlebar's var(--titlebar-icon-size). The glyph's
 *  box is its size whether or not the font has come. */
function Icon({ name, size = 16 }) {
  return jsx('i', { 'aria-hidden': true, className: `codicon codicon-${ICONS[name] || ICONS.page}`,
    style: { display: 'inline-block', fontSize: size, width: size, height: size, flexShrink: 0 } })
}

function useHover() {
  const [h, setH] = useState(false)
  return [h, { onMouseEnter: () => setH(true), onMouseLeave: () => setH(false) }, setH]
}

/** A hover that shows something over other things (a tile's tooltip) must not outlive the pointer: no mouseleave
 *  comes when the page scrolls or a wheel turns elsewhere with the pointer still, nor when the window loses the
 *  pointer. While `on`, a wheel or a move whose target is outside `ref`, a scroll that leaves the last pointer
 *  spot off it, the pointer leaving the window, or the window's blur call `off`. */
function useHoverGuard(ref, on, off) {
  useEffect(() => {
    if (!on) return undefined
    let at = null
    const outside = t => !(t instanceof Node) || !ref.current?.contains(t)
    const move = e => { at = [e.clientX, e.clientY]; if (outside(e.target)) off() }
    const wheel = e => { if (outside(e.target)) off() }
    const scroll = () => { if (!at || outside(document.elementFromPoint(at[0], at[1]))) off() }
    const leave = e => { if (!e.relatedTarget) off() }
    const offs = [listen(CTX, window, 'pointermove', move, true), listen(CTX, window, 'wheel', wheel, { capture: true, passive: true }),
      listen(CTX, window, 'scroll', scroll, true), listen(CTX, document, 'mouseout', leave), listen(CTX, window, 'blur', off)]
    return () => offs.forEach(f => f?.())
  }, [on])
}

/** Whether the keyboard's focus is inside the element (its buttons that show on hover show for the keyboard
 *  too). A click focuses a button without :focus-visible: that does not hold them once the pointer leaves. */
function useFocusWithin() {
  const [f, setF] = useState(false)
  const keyboard = el => { try { return el.matches(':focus-visible') } catch { return true } }
  return [f, { onFocus: e => setF(keyboard(e.target)), onBlur: e => { if (!e.currentTarget.contains(e.relatedTarget)) setF(false) } }]
}

/** The width of the element `ref` holds, kept current (0 before it is laid out): a row that drops or shortens
 *  what it shows to fit. */
function useWidth(ref) {
  const [w, setW] = useState(0)
  useLayoutEffect(() => {
    const el = ref.current
    if (!el) return undefined
    const measure = () => setW(el.clientWidth)
    measure()
    let ro = null
    try { ro = new ResizeObserver(measure); ro.observe(el) } catch {}
    return () => ro?.disconnect()
  }, [])
  return w
}

/** Where a closed menu or dialog gives the keyboard's focus back: unless the focus went somewhere on its own
 *  (a click elsewhere, a field that opened), to the control that had it when it opened, else to `back` (the
 *  card or row it belongs to; the button that opened it can be gone with the hover). */
function useFocusBack(back = null) {
  useEffect(() => {
    let opener = null
    try { opener = document.activeElement !== document.body ? document.activeElement : null } catch {}
    return () => {
      try {
        const a = document.activeElement
        if (a && a !== document.body && a.isConnected) return
        const to = [opener, back?.current].find(el => el && el.isConnected && el.tabIndex >= 0)
        to?.focus({ preventScroll: true })
      } catch {}
    }
  }, [])
}

// React.memo where the host's React has it (a stub without it: the component as it is).
const memo = typeof React.memo === 'function' ? React.memo : c => c

/** `count` (a number, 0 for none): a count after the icon, in room for two digits while there is one; with none
 *  the button is its icon's, the icon centred (V6f: a 48 px button, its icon at the left). The header's spacer
 *  takes up what it gives or takes: the title keeps its place. `small`: in a pane's header, Hermes' buttons there
 *  (right-sidebar/index.tsx: Button size "icon-xs", its labelled ones "xs"): 24 px, an icon's square, its 13 px glyph. */
/** `tip`: a longer tooltip than its name (`title`, also its aria-label). */
function IconButton({ icon, title, tip, onClick, active, label, pressed, armed, data, count, disabled = false, small = false }) {
  const [h, hp] = useHover()
  return jsxs('button', {
    type: 'button',
    disabled,
    title: tip || title,
    'aria-label': title,
    'aria-pressed': armed !== undefined ? Boolean(armed) : pressed,
    ...(data || {}),
    // While its menu is open, its own press must not count as a click outside that menu.
    onMouseDown: active ? e => e.stopPropagation() : undefined,
    onClick,
    ...hp,
    // Hermes' buttons: an icon button its 4px, one with a label its text buttons' 2.5px; both its focus ring.
    className: label ? TEXT_BTN : ICON_BTN,
    style: {
      ...font,
      display: 'inline-flex',
      alignItems: 'center',
      justifyContent: 'center',
      boxSizing: 'border-box',
      gap: small ? 4 : 6,
      height: small ? 24 : 30,
      minWidth: small ? 24 : 0,
      padding: small ? (label ? '0 8px 0 6px' : count ? '0 6px 0 5px' : 0) : label ? '0 12px' : count ? '0 6px 0 8px' : '0 8px', // its 14 px glyph: a 30 px square
      border: 0,
      cursor: disabled ? 'default' : 'pointer',
      opacity: disabled ? 0.5 : 1, // Hermes' disabled:opacity-50
      fontSize: small && label ? 11 : 12,
      // armed (a mode it turns on, on now: picking): pressed, with the chosen chip's tinted look (Chip)
      color: disabled ? C.text2 : armed ? C.accent : active || h ? C.fg : C.text2,
      background: disabled ? 'transparent' : armed ? C.accentBg : active || h ? C.hover : 'transparent'
    },
    children: [
      jsx(Icon, { name: icon, size: small ? 13 : 'var(--titlebar-icon-size, 14px)' }),
      label ? jsx('span', { children: label }) : null,
      count ? jsx('span', { style: { minWidth: '2ch', textAlign: 'left', fontVariantNumeric: 'tabular-nums' }, children: String(count) }) : null
    ]
  })
}

/** `more` (a title): the chip also opens a menu, marked with a chevron. `max` (px): its label is cut there with
 *  an ellipsis, the whole label in its tooltip (a long folder name: the chips stay on their row). */
function Chip({ label, active, onClick, more = null, max = 0 }) {
  const [h, hp] = useHover()
  return jsxs('button', {
    type: 'button',
    onClick,
    'aria-pressed': Boolean(active),
    ...(more ? { title: more, 'aria-haspopup': 'menu' } : {}),
    ...hp,
    className: TEXT_BTN,
    style: {
      ...font,
      display: 'inline-flex',
      alignItems: 'center',
      flexShrink: 0,
      // `max`: the whole chip at most (its padding and chevron in it), its name cut to what is left
      ...(max ? { maxWidth: max, boxSizing: 'border-box' } : {}),
      whiteSpace: 'nowrap',
      gap: 4,
      height: 30,
      padding: more ? '0 8px 0 14px' : '0 14px',
      border: 0,
      cursor: 'pointer',
      fontSize: 13,
      // The chosen one is a tinted pill, the others ghost.
      color: active || h ? C.fg : C.text2,
      background: active ? C.accentBg : h ? C.card : 'transparent'
    },
    children: [
      max ? jsx('span', { title: label, style: { minWidth: 0, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }, children: label }) : label,
      more ? jsx(Icon, { name: 'chevron', size: 14 }) : null
    ]
  })
}

// ---------------------------------------------------------------- footer row + its twin

const rowText = { padding: '8px 12px', fontSize: '0.6875rem', lineHeight: '1rem', textAlign: 'left' }

function RowButton({ label, title, onClick, opaque }) {
  const [hover, hp] = useHover()
  return jsx('button', {
    type: 'button',
    title,
    onClick,
    ...hp,
    className: FOCUS,
    style: {
      ...rowText,
      display: 'block',
      border: 0,
      // 11px text: the secondary ink (74%), the lightest of Hermes' text tokens that keeps 4.5:1 in its own
      // light and dark skins (tertiary is about 3.6:1 on a light skin, quaternary about 3:1 on a dark one).
      color: hover ? C.fg : C.text2,
      background: hover ? hoverFill : opaque ? C.bg : 'transparent',
      cursor: 'pointer',
      transition: 'color 120ms ease'
    },
    children: label
  })
}

function FloatingFooter({ label, onClick, spot }) {
  return jsx('div', {
    style: { position: 'fixed', left: spot.left, width: spot.width, bottom: spot.bottom, zIndex: 40, display: 'flex', background: C.bg },
    children: jsx(RowButton, { label, onClick, opaque: true })
  })
}

// ---------------------------------------------------------------- gallery

/** What a card's preview draws: the stored picture when the artifact has one ('pic'); a model without one, a
 *  still placeholder of the host (its thumbnail page never makes a WebGL context, so a frame would show only a
 *  dot at card scale: 'still'); any other type its page in a frame ('frame'). A picture that fails to load
 *  falls back to the frame (or the placeholder). */
function thumbKind(art, picFailed = false) {
  if (art.preview && !picFailed) return 'pic'
  return art.type === 'model' ? 'still' : 'frame'
}

// A card's frame runs the type's whole page: one costs megabytes of memory. So a frame is mounted only while
// its card is near the window (THUMB_MARGIN) and unmounted when it leaves (the HTML stays cached), and at
// most THUMB_LOADS frames load at once (a slot is held from the fetch until the frame's load, or its
// unmount, or THUMB_LOAD_MS).
const THUMB_MARGIN = '300px'
const THUMB_LOADS = 3
const THUMB_LOAD_MS = 8000
/** A frame of ours loads at once. SandboxedFrame makes every frame loading="lazy", which leaves the browser to
 *  decide when: a card's frame (a large page scaled down in a scrolling list) or a viewer's could wait, dark,
 *  until the next scroll (V6: minutes after a resize or a refresh). When a frame is mounted is ours to say
 *  already (a card only near the window, THUMB_MARGIN). */
function eager(f) {
  if (f && f.getAttribute('loading') !== 'eager') f.setAttribute('loading', 'eager')
}

function Thumb({ ctx, art, height }) {
  const t = usePluginI18n(ID)
  const box = useRef(null)
  const [near, setNear] = useState(false) // the card is in or near the window
  const [src, setSrc] = useState(null)
  const [pic, setPic] = useState(null) // the stored preview picture (art.preview), shown instead of a frame
  const [picFailed, setPicFailed] = useState(false)
  const [w, setW] = useState(0)
  const loaded = useRef(null) // ends the load slot this card holds
  const drawn = () => {
    const f = frame.current
    loaded.current?.()
    if (f) setTimeout(() => { f.style.opacity = '1' }, 120)
  }
  // Its document is in the frame (documentUrl), not only the small page that asks for it: that one's own load says nothing.
  useEffect(() => src ? listen(ctx, window, 'message', e => { if (e.data?.__hermes_document_loaded && e.source === frame.current?.contentWindow) drawn() }) : undefined, [src])
  const frame = useRef(null)
  useLayoutEffect(() => eager(frame.current))
  useLayoutEffect(() => {
    const el = box.current
    if (!el) return undefined
    setW(el.clientWidth)
    const ro = new ResizeObserver(() => setW(el.clientWidth))
    ro.observe(el)
    const io = new IntersectionObserver(entries => {
      const e = entries[entries.length - 1]
      if (e) setNear(e.isIntersecting)
    }, { rootMargin: THUMB_MARGIN })
    io.observe(el)
    return () => {
      ro.disconnect()
      io.disconnect()
    }
  }, [])
  const kind = thumbKind(art, picFailed)
  const revision = useValue($thumbRevision)
  useEffect(() => { if (near && kind === 'frame' && CTX) watchTheme() }, [near, kind])
  useEffect(() => {
    setPicFailed(false)
  }, [art.id, art.version])
  useEffect(() => {
    if (!near || kind === 'still') return undefined
    let live = true
    if (kind === 'pic') {
      queueThumb(() => fetchPreview(ctx, art.id, art.version))
        .then(p => { if (live) p ? setPic(p) : setPicFailed(true) })
        .catch(() => { if (live) setPicFailed(true) })
      return () => { live = false }
    }
    // A card that left before its turn costs nothing.
    queueThumb(() => !live ? Promise.resolve() : fetchHtml(ctx, art.id, art.version, { thumb: true, stamp: htmlStamp(art) }).then(u => new Promise(done => {
      if (!live) return done()
      // No load heard in THUMB_LOAD_MS: the slot goes, and the frame shows as it is (never a dark box for good).
      const timer = setTimeout(() => { if (frame.current) frame.current.style.opacity = '1'; end() }, THUMB_LOAD_MS)
      const end = () => { clearTimeout(timer); if (loaded.current === end) loaded.current = null; done() }
      loaded.current = end
      setSrc(u)
    }))).catch(() => {})
    return () => {
      live = false
      loaded.current?.() // a card that leaves gives its load slot back at once
      setSrc(null) // and its frame: unmounted
    }
  }, [near, kind, art.id, art.version, htmlStamp(art), kind === 'frame' ? revision : 0])
  const VW = 1280
  const scale = w ? w / VW : 0.2
  const held = useValue($frameHold) > Date.now() // a hung page's process is being released: no frame now
  return jsx('div', {
    ref: box,
    style: { position: 'relative', height, overflow: 'hidden', background: C.bg, pointerEvents: 'none' },
    children: kind === 'pic' && pic
      ? jsx('img', { src: pic, alt: '', draggable: false, style: { position: 'absolute', inset: 0, width: '100%', height: '100%', objectFit: 'cover' } })
      : kind === 'still'
      ? jsxs('div', {
          style: { position: 'absolute', inset: 0, display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', gap: 8, color: C.text2, fontSize: 12,
            background: `linear-gradient(135deg, ${C.hover}, transparent)` },
          children: [jsx(Icon, { name: TYPE_ICON[art.type] || 'page', size: 40 }), jsx('span', { children: t('noPreviewYet') })]
        })
      : kind === 'frame' && src && near && !held
      ? jsx(SandboxedFrame, {
          ref: frame,
          src,
          title: art.title,
          onLoad: () => { if (!asksForDocument(src)) drawn() },
          // Hidden until it has drawn: a frame paints white before its page's own background arrives.
          style: { position: 'absolute', left: 0, top: 0, width: VW, height: height / scale, transform: `scale(${scale})`, transformOrigin: '0 0', border: 0, opacity: 0, transition: 'opacity 160ms ease' }
        })
      : jsx('div', { style: { position: 'absolute', inset: 0, background: `linear-gradient(135deg, ${C.hover}, transparent)` } })
  })
}

function TypeBadge({ type, size = 32 }) {
  return jsx('div', {
    style: { width: size, height: size, borderRadius: C.rMd, flexShrink: 0, display: 'flex', alignItems: 'center', justifyContent: 'center', color: C.fg, background: C.bg },
    children: jsx(Icon, { name: TYPE_ICON[type] || 'page', size: size * 0.5 })
  })
}

/** The default design system, set from the gallery without opening it (the same store setting as the
 *  toggle on the system's own page: one default at a time). */
async function setDefaultDs(ctx, art, on) {
  try {
    const r = await ctx.rest(`/artifacts/${enc(art.id)}/op`, { method: 'POST', body: { op: 'ds.default', args: { on } } })
    $dsDefault.set(r?.default || null)
    toast(r?.default === art.id ? T('dsOn', art.title) : T('dsOff'))
  } catch (err) {
    toast(errText(err), 'error')
  }
}

function DsBadge({ art }) {
  const t = usePluginI18n(ID)
  const def = useValue($dsDefault)
  if (art.type !== 'design-system' || def !== art.id) return null
  return jsx('span', {
    title: t('dsDefaultTitle'),
    style: { flexShrink: 0, fontSize: 12, fontWeight: 500, padding: '2px 9px', borderRadius: C.rSm, color: C.accent, background: C.accentBg },
    children: t('dsDefault')
  })
}

/** The types a design system applies to (the New tiles offer a system for these). */
const DS_KINDS = ['slides', 'design', 'dashboard', 'motion']
/** The design system a type uses when not the general default: the server's pick from its ••• menu. */
const $tileDs = atom({}) // {kind: dsId | 'none'} (server: design_system_for)

/** Sets (id) or clears (null → follow the default) the pick of a type on the server. */
async function setTileDs(ctx, kind, id) {
  try {
    const r = await ctx.rest('/design-system-for', { method: 'POST', body: { type: kind, id } })
    $tileDs.set(r?.design_system_for || {})
  } catch (err) {
    toast(errText(err), 'error')
  }
}

/** One-time move of picks kept in the browser to the server (only where the server has none). */
let migratingDs = false
async function migrateTileDs(ctx, server) {
  const old = ctx.storage.get('tileDs')
  if (migratingDs || !old || typeof old !== 'object') return
  migratingDs = true
  for (const kind of DS_KINDS) if (old[kind] && !server[kind]) await setTileDs(ctx, kind, old[kind])
  ctx.storage.set('tileDs', null)
  migratingDs = false
}

/** A new chat whose message box holds what to make (the guide hands over the design system). */
async function startNew(ctx, kind) {
  const text = T(`prompt_${kind}`)
  host.newChat()
  for (let i = 0; i < 20; i++) {
    await new Promise(r => setTimeout(r, 150))
    if (await host.composer.setDraft('new', text).catch(() => false)) return
  }
}

/** The design system choice of a tile: the default first, the others, none; manage, make one. */
function TileDsMenu({ ctx, kind, onClose }) {
  const t = usePluginI18n(ID)
  const list = useValue($list)
  const def = useValue($dsDefault)
  const own = useValue($tileDs)[kind] || null // null: follows the general default
  const systems = list.filter(a => a.type === 'design-system').sort((a, b) => (b.id === def) - (a.id === def))
  const defTitle = systems.find(s => s.id === def)?.title || t('dsNone')
  const choose = id => () => {
    setTileDs(ctx, kind, id)
    onClose()
  }
  return jsx(PopMenu, {
    onClose,
    width: 280,
    items: [
      { header: t('dsChoice') },
      { key: 'default', label: t('dsDefault'), checked: !own, right: defTitle, onClick: choose(null) },
      ...systems.map(s => ({ key: s.id, icon: 'palette', label: s.title, checked: own === s.id, right: s.id === def ? t('dsYourDefault') : '', onClick: choose(s.id) })),
      { key: 'none', label: t('dsNone'), checked: own === 'none', onClick: choose('none') },
      { sep: true },
      { icon: 'filter', label: t('dsManage'), onClick: () => (onClose(), $types.set(['design-system']), showFolder(null)) },
      { icon: 'plus', label: t('dsNewFirst'), onClick: () => (onClose(), startNew(ctx, 'design-system')) }
    ]
  })
}

/** How many menus, popovers and dialogs of this half are open: while any is, no tile shows its tooltip (one
 *  opening takes a tooltip shown away), so a tooltip never peeks out behind a menu. */
const $popups = atom(0)
function usePopupOpen(on = true) {
  useEffect(() => {
    if (!on) return undefined
    $popups.set($popups.get() + 1)
    return () => $popups.set(Math.max(0, $popups.get() - 1))
  }, [on])
}

/** A New tile's tooltip: its name, by Hermes, what it makes. Under the tile and its name (`top`: never over
 *  them), flipped above it when there is no room below (useFit); `x` keeps it inside sideways (NewTile). */
function TileTip({ kind, x, width, top }) {
  const t = usePluginI18n(ID)
  const ref = useRef(null)
  useFit(ref, top, 6)
  return jsxs('div', {
    ref,
    role: 'tooltip',
    style: { position: 'absolute', left: x == null ? '50%' : x, top, transform: x == null ? 'translateX(-50%)' : 'none', zIndex: 30, width, padding: '10px 12px', borderRadius: C.rLg,
      background: C.pop, border: `1px solid ${C.line}`, boxShadow: C.shadowPop, pointerEvents: 'none', ...font },
    children: [
      jsx('div', { style: { fontSize: 13, fontWeight: 500, color: C.fg }, children: t(`tile_${kind}`) }),
      jsx('div', { style: { fontSize: 11.5, color: C.text2, margin: '1px 0 4px' }, children: t('tileBy') }),
      jsx('div', { style: { fontSize: 12.5, color: C.text2, lineHeight: 1.4 }, children: t(`tileAbout_${kind}`) })
    ]
  })
}

function NewTile({ ctx, kind }) {
  const tone = `var(--ui-${TILE_TONES[kind]}, ${C.accent})`
  const t = usePluginI18n(ID)
  // Hovered by a real move of the pointer onto it: a scroll that brings it under a still pointer makes the browser's
  // own mouseenter, with no movement (V6d: another tile's tooltip up within 100 ms of a wheel turn). Never while a
  // menu is open, nor from a move made then: the press that closes the menu only closes it (V6e: the tooltip of the
  // tile under that press showed as the menu went).
  const [h, setH] = useState(false)
  const hp = { onMouseMove: e => { if (!h && !$popups.get() && (e.movementX || e.movementY)) setH(true) }, onMouseLeave: () => setH(false) }
  const [f, fp] = useFocusWithin()
  const [menu, setMenu] = useState(false)
  const popups = useValue($popups)
  useEffect(() => { if (popups) setH(false) }, [popups])
  const ds = DS_KINDS.includes(kind)
  // The tooltip is wider than its tile: centred under it, but kept inside what is visible (the first clipping parent, else the window).
  const wrap = useRef(null)
  useHoverGuard(wrap, h, () => setH(false))
  const [tipX, setTipX] = useState(null)
  const [tipTop, setTipTop] = useState(132) // under the tile and its name (measured)
  const TIP_W = 230
  useLayoutEffect(() => {
    if (!(h || f) || !wrap.current) return
    const r = wrap.current.getBoundingClientRect()
    let lo = 0, hi = window.innerWidth
    for (let p = wrap.current.parentElement; p && p !== document.body; p = p.parentElement) {
      const cs = getComputedStyle(p)
      if (cs.overflowX !== 'visible' || cs.overflow !== 'visible') { const b = p.getBoundingClientRect(); lo = Math.max(lo, b.left); hi = Math.min(hi, b.right); break }
    }
    const want = r.left + r.width / 2 - TIP_W / 2
    setTipX(Math.max(lo + 8, Math.min(hi - 8 - TIP_W, want)) - r.left)
    setTipTop(Math.round(r.height) + 6)
  }, [h, f])
  return jsxs('div', {
    ...hp,
    ...fp,
    ref: wrap,
    'data-artifact-template': kind,
    style: { position: 'relative' },
    children: [
      jsxs('button', {
        type: 'button',
        onClick: () => startNew(ctx, kind),
        // Hermes' focus ring around the tile and its name, with room inside it (the padding, given back by the
        // margin, so the tiles do not move): the name never touches the ring.
        className: TEXT_BTN,
        style: { ...font, display: 'flex', flexDirection: 'column', gap: 8, boxSizing: 'border-box', width: 'calc(100% + 8px)', border: 0, padding: 4, margin: -4, background: 'transparent', cursor: 'pointer', textAlign: 'left' },
        children: [
          jsx('div', {
            style: {
              width: '100%',
              height: 96,
              borderRadius: C.rXl,
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              color: `color-mix(in srgb, ${tone} 18%, ${C.fg})`,
              background: `color-mix(in srgb, ${tone} ${h || f ? 32 : 20}%, ${C.card})`,
              transition: 'background 140ms ease'
            },
            children: jsx(Icon, { name: kind === 'page' ? 'code' : TYPE_ICON[kind], size: 30 })
          }),
          jsx('span', { style: { fontSize: 13, color: C.fg, paddingBottom: 2 }, children: t(`tile_${kind}`) })
        ]
      }),
      (h || f) && !popups ? jsx(TileTip, { kind, x: tipX, width: TIP_W, top: tipTop }) : null,
      ds && (h || f || menu)
        ? jsx('div', {
            style: { position: 'absolute', top: 6, right: 6 },
            children: [
              jsx(OverlayBtn, { icon: 'more', title: t('dsChoice'), active: menu, onClick: () => setMenu(!menu) }, 'b'),
              menu ? jsx(TileDsMenu, { ctx, kind, onClose: () => setMenu(false) }, 'm') : null
            ]
          })
        : null
    ]
  })
}

/** A small round button laid over a card or tile (••• and the pin). */
function OverlayBtn({ icon, title, active, onClick }) {
  const [h, hp] = useHover()
  return jsx('button', {
    type: 'button',
    title,
    'aria-label': title,
    ...hp,
    // Its own press must not reach the open menu's "click outside": that would close the menu and this
    // click would open it again at once.
    onMouseDown: e => e.stopPropagation(),
    onClick: e => (e.stopPropagation(), onClick(e)),
    'aria-pressed': active === undefined ? undefined : Boolean(active),
    // Over a preview of any colour: an opaque surface of Hermes' own, a stroke, a clear icon. Hermes' floating
    // control (button.tsx variant floating: the popover fill and shadow-md) with its icon-button radius and ring.
    className: `${ICON_BTN} ${SHADOW}`,
    style: { width: 32, height: 32, display: 'inline-flex', alignItems: 'center', justifyContent: 'center', padding: 0, cursor: 'pointer',
      border: `1px solid ${active ? C.accent : C.line}`, color: active ? C.accent : C.fg,
      background: active ? `color-mix(in srgb, ${C.accent} 18%, ${C.pop})` : h ? `color-mix(in srgb, ${C.fg} 10%, ${C.pop})` : C.pop },
    children: jsx(Icon, { name: icon, size: 16 })
  })
}

async function patchMeta(ctx, art, body) {
  await ctx.rest(`/artifacts/${enc(art.id)}/meta`, { method: 'POST', body }).catch(e => toast(errText(e), 'error'))
  dropHtml(art.id) // its document carries the title
  await refresh(ctx)
}

/** Text to the system clipboard: the SDK's OS door (ctx.os.writeClipboard: resolves false where the shell
 *  has no clipboard, never throws), else the browser's. Resolves whether it went. */
async function writeClipboard(text) {
  try {
    if (typeof CTX?.os?.writeClipboard === 'function' && (await CTX.os.writeClipboard(String(text))) === true) return true
  } catch {}
  try {
    if (globalThis.navigator?.clipboard?.writeText) {
      await globalThis.navigator.clipboard.writeText(String(text))
      return true
    }
  } catch {}
  return false
}

/** Copy link: "Link copied", or the link itself in the toast when no clipboard took it. */
async function copyText(text) {
  if (await writeClipboard(text)) toast(T('linkCopied'))
  else toast(text)
}
/** Opens the artifact in Hermes Desktop (the page reads ?artifact= on arrival), at a part of it when one is named. */
const artifactLink = (id, part) => `hermes://open${PAGE}?artifact=${enc(id)}${part ? `&part=${enc(part)}` : ''}`

/** Duplicate (a card's menu, the title menu): the copy under the next free copy title, which the server picks
 *  (api.copy_title) in the gallery's language. Resolves its record, or null. */
async function duplicateArt(ctx, art) {
  const r = await ctx.rest(`/artifacts/${enc(art.id)}/duplicate`, { method: 'POST', body: { word: tr('copyWord') } }).catch(e => (toast(errText(e), 'error'), null))
  if (!r) return null
  await refresh(ctx)
  toast(tr('duplicated'))
  return r
}

/** The card menu's letter keys, the same while the menu is open and on a focused card or row: P pin, R rename,
 *  D duplicate, C copy link, M move to (the menu opens there). Delete has none: it asks first, in the menu. */
const CARD_KEYS = { p: 'pin', r: 'rename', d: 'duplicate', c: 'link', m: 'move' }
function cardKey(e) {
  const el = e.target
  if (e.metaKey || e.ctrlKey || e.altKey || /^(INPUT|TEXTAREA|SELECT)$/.test(el?.tagName || '') || el?.isContentEditable) return null
  return CARD_KEYS[String(e.key || '').toLowerCase()] || null
}
/** A card action by its key (CARD_KEYS), Move to aside. */
function cardAction(ctx, art, k, onRename) {
  if (k === 'pin') return patchMeta(ctx, art, { pinned: !art.pinned })
  if (k === 'rename') return onRename()
  if (k === 'duplicate') return duplicateArt(ctx, art)
  if (k === 'link') return copyText(artifactLink(art.id))
}

/** A card's ••• menu (also on right click): Pin, Rename, Duplicate, Copy link, Move to, Delete; `start` 'move'
 *  opens it on Move to. Its letter keys (CARD_KEYS) act at once. */
/** Move to (a card's menu, the open artifact's title menu): a folder by name, a new one, or none. */
function MoveMenu({ ctx, art, onClose, onBack, align = 'left', back = null }) {
  const t = usePluginI18n(ID)
  const folders = useValue($folders)
  const [q, setQ] = useState('')
  const name = q.trim()
  const hits = folders.filter(f => !name || f.toLowerCase().includes(name.toLowerCase()))
  const moveTo = f => async () => {
    onClose()
    if (f && !folders.includes(f)) await ctx.rest('/folders', { method: 'POST', body: { name: f } }).catch(() => {})
    await patchMeta(ctx, art, { folder: f || '' })
    toast(f ? t('movedTo', f) : t('movedOut'))
  }
  return jsx(PopMenu, {
    onClose,
    align,
    back,
    width: 280,
    items: [
      { icon: 'back', label: t('moveTo'), onClick: onBack },
      { sep: true },
      { input: true, key: 'q', value: q, placeholder: t('folderSearch'), onChange: setQ, onEnter: () => name && (folders.includes(name) || name.length <= FOLDER_MAX) && moveTo(name)() },
      ...(name && !folders.some(f => f.toLowerCase() === name.toLowerCase())
      ? [name.length > FOLDER_MAX ? { key: 'create', icon: 'plus', label: t('folderTooLong', FOLDER_MAX), disabled: true, wrap: true } : { key: 'create', icon: 'plus', label: t('createFolder', name), onClick: moveTo(name) }]
      : []),
      // Where it is now: checked, and no move to there.
      ...hits.map(f => ({ key: `f:${f}`, icon: 'folder', label: f, checked: art.folder === f, disabled: art.folder === f, onClick: moveTo(f) })),
      { key: 'none', icon: 'folder', label: t('noFolder'), checked: !art.folder, disabled: !art.folder, onClick: moveTo('') }
    ]
  })
}

function CardMenu({ ctx, art, onClose, onRename, align = 'right', start = 'main', back = null }) {
  const t = usePluginI18n(ID)
  const def = useValue($dsDefault)
  const [view, setView] = useState(start)
  const [confirm, setConfirm] = useState(false)
  const act = fn => () => (onClose(), fn())
  const run = k => act(() => cardAction(ctx, art, k, onRename))
  useEffect(() => {
    if (view !== 'main') return undefined
    return listen(ctx, window, 'keydown', e => {
      const k = cardKey(e)
      if (!k) return
      e.preventDefault()
      if (k === 'move') setView('move')
      else run(k)()
    })
  }, [view, art])
  if (view === 'move') return jsx(MoveMenu, { ctx, art, onClose, onBack: () => setView('main'), align, back })
  return jsx(PopMenu, {
    onClose,
    align,
    back,
    width: 240,
    items: [
      { icon: 'pin', label: art.pinned ? t('unpin') : t('pin'), right: 'P', onClick: run('pin') },
      { icon: 'pencil', label: t('rename'), right: 'R', onClick: run('rename') },
      { icon: 'copy', label: t('duplicate'), right: 'D', onClick: run('duplicate') },
      { icon: 'link', label: t('copyLink'), right: 'C', onClick: run('link') },
      { icon: 'folder', label: t('moveTo'), right: 'M', sub: true, onClick: () => setView('move') },
      ...(art.type === 'design-system'
        ? [{ sep: true }, { icon: 'palette', label: def === art.id ? t('dsUnset') : t('dsMake'), onClick: act(() => setDefaultDs(ctx, art, def !== art.id)) }]
        : []),
      { sep: true },
      {
        icon: 'trash',
        label: confirm ? t('delConfirm') : t('delete'),
        sub2: confirm ? t('delConfirmSub') : '',
        danger: true,
        onClick: async () => {
          if (!confirm) return setConfirm(true)
          onClose()
          await deleteArtifact(ctx, art)
          refresh(ctx)
        }
      }
    ]
  })
}

/** The title on a card or row; Rename opens a dialog over the gallery. */
function TitleText({ ctx, art, renaming, setRenaming, style, back }) {
  return jsxs(Fragment, { children: [
    jsx('div', { style, children: art.title }),
    renaming ? jsx(RenameDialog, { ctx, art, back, onClose: () => setRenaming(false) }) : null
  ] })
}

const META_CHARS = 300 // a title or a description at most (api.py META_TEXT_MAX)
/** How many characters a field's words are over the most that is kept of them. */
const charsOver = (text, most) => Math.max(0, text.trim().length - most)
/** Said by such a field: its words stay whole in it, and its Save or Send is off until they fit. */
function TooLong({ over, style }) {
  const t = usePluginI18n(ID)
  return over ? jsx('div', { role: 'status', style: { ...font, fontSize: 12, color: C.text2, ...style }, children: t('tooLong', over) }) : null
}

/** Rename, or (details) Edit details: the title and the description the gallery's card shows. */
function RenameDialog({ ctx, art, onClose, back, details = false }) {
  const t = usePluginI18n(ID)
  const [name, setName] = useState(art.title)
  const [about, setAbout] = useState(art.description || '')
  usePopupOpen()
  useFocusBack(back)
  const heading = details ? t('editDetails') : t('renameTitle')
  const changed = name.trim() && (name.trim() !== art.title || (details && about.trim() !== (art.description || '')))
  const nameOver = charsOver(name, META_CHARS), aboutOver = details ? charsOver(about, META_CHARS) : 0
  const ready = changed && !nameOver && !aboutOver
  const save = () => ready && (onClose(), patchMeta(ctx, art, details ? { title: name.trim(), description: about.trim() } : { title: name.trim() }))
  return jsx('div', {
    role: 'dialog',
    'aria-modal': 'true',
    'aria-label': heading,
    onClick: e => (e.stopPropagation(), e.target === e.currentTarget && onClose()),
    onMouseDown: e => e.stopPropagation(),
    className: SCRIM,
    style: { position: 'fixed', inset: 0, zIndex: 100, display: 'flex', alignItems: 'center', justifyContent: 'center' },
    children: jsxs('div', {
      style: { ...font, width: 400, maxWidth: 'calc(100vw - 32px)', padding: 22, borderRadius: C.rXl, border: `1px solid ${C.line}`, background: C.pop, boxShadow: C.shadowModal },
      children: [
        jsx('div', { style: { fontSize: 16, fontWeight: 600, color: C.fg, marginBottom: 14 }, children: heading }),
        jsx('input', {
          autoFocus: true,
          value: name,
          onFocus: e => e.target.select(),
          onChange: e => setName(e.target.value),
          onKeyDown: e => { e.stopPropagation(); if (e.key === 'Escape') onClose(); if (e.key === 'Enter') save() },
          'aria-label': details ? t('detailsTitle') : t('renameTitle'),
          className: INPUT,
          style: { ...font, width: '100%', boxSizing: 'border-box', height: 36, padding: '0 12px', borderWidth: 1, borderStyle: 'solid', color: C.fg, fontSize: 15 }
        }),
        jsx(TooLong, { over: nameOver, style: { marginTop: 6 } }),
        details
          ? jsx('textarea', {
              value: about,
              rows: 4,
              placeholder: t('description'),
              onChange: e => setAbout(e.target.value),
              onKeyDown: e => { e.stopPropagation(); if (e.key === 'Escape') onClose() },
              'aria-label': t('description'),
              className: INPUT,
              style: { ...font, width: '100%', boxSizing: 'border-box', marginTop: 10, padding: '8px 12px', borderWidth: 1, borderStyle: 'solid', color: C.fg, fontSize: 14, resize: 'vertical' }
            })
          : null,
        jsx(TooLong, { over: aboutOver, style: { marginTop: 6 } }),
        jsxs('div', { style: { display: 'flex', justifyContent: 'flex-end', gap: 8, marginTop: 14 }, children: [
          jsx('button', { type: 'button', onClick: onClose, className: TEXT_BTN, style: { ...font, height: 32, padding: '0 14px', border: `1px solid ${C.hair}`, background: 'transparent', color: C.fg, fontSize: 14, cursor: 'pointer' }, children: t('cancel') }),
          jsx('button', { type: 'button', disabled: !ready, onClick: save, className: TEXT_BTN, style: { ...font, height: 32, padding: '0 14px', border: 0, background: ready ? C.fg : C.card, color: ready ? C.bg : C.text3, fontSize: 14, fontWeight: 500, cursor: changed ? 'pointer' : 'default' }, children: t('save') })
        ] })
      ]
    })
  })
}

/** View source (the title menu): the version's files, read only, each text file in the theme's mono font with
 *  Copy file; a binary or an oversized file is named without its text (api.py _source_texts). */
function SourceDialog({ ctx, art, v, onClose }) {
  const t = usePluginI18n(ID)
  const [files, setFiles] = useState(null)
  const [chosenName, setChosenName] = useState(null)
  usePopupOpen()
  useFocusBack()
  useEffect(() => {
    ctx.rest(`/artifacts/${enc(art.id)}/files?v=${v}&text=1`)
      .then(r => setFiles(r.files || []))
      .catch(e => (toast(errText(e), 'error'), onClose()))
  }, [art.id, v])
  // Esc closes this dialog only, before the viewer's own Esc sees it.
  useEffect(() => listen(ctx, window, 'keydown', e => e.key === 'Escape' && (e.stopPropagation(), onClose()), true), [])
  const chosen = files && (files.find(f => f.name === chosenName) || files.find(f => f.text !== null) || files[0])
  const copyFile = async () => {
    if (await writeClipboard(chosen.text)) toast(t('sourceCopied'))
    else toast(t('sourceCopyFailed'), 'error')
  }
  const fileButton = f => jsx('button', {
    type: 'button',
    onClick: () => setChosenName(f.name),
    'aria-pressed': f === chosen,
    title: f.name,
    className: `${MENU_ROW} ${TEXT_BTN}`,
    style: { ...font, display: 'block', width: '100%', textAlign: 'left', padding: '5px 8px', border: 0, borderRadius: C.rSm, cursor: 'pointer', fontSize: 13,
      whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis', color: f.text === null ? C.text3 : C.fg, background: f === chosen ? C.hover : 'transparent' },
    children: f.name
  }, f.name)
  return jsx('div', {
    role: 'dialog',
    'aria-modal': 'true',
    'aria-label': t('sourceTitle', art.title),
    onClick: e => (e.stopPropagation(), e.target === e.currentTarget && onClose()),
    onMouseDown: e => e.stopPropagation(),
    className: SCRIM,
    style: { position: 'fixed', inset: 0, zIndex: 100, display: 'flex', alignItems: 'center', justifyContent: 'center' },
    children: jsxs('div', {
      style: { ...font, display: 'flex', flexDirection: 'column', width: 960, maxWidth: 'calc(100vw - 32px)', height: 'calc(100vh - 96px)', padding: 18, boxSizing: 'border-box', borderRadius: C.rXl, border: `1px solid ${C.line}`, background: C.pop, boxShadow: C.shadowModal },
      children: [
        jsxs('div', { style: { display: 'flex', alignItems: 'center', gap: 8, marginBottom: 12 }, children: [
          jsx('div', { style: { flex: 1, minWidth: 0, fontSize: 16, fontWeight: 600, color: C.fg, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }, children: t('sourceTitle', art.title) }),
          chosen?.text != null ? jsx(IconButton, { icon: 'copy', title: t('sourceCopy'), label: t('sourceCopy'), onClick: copyFile }) : null,
          jsx(IconButton, { icon: 'close', title: t('close'), onClick: onClose })
        ] }),
        !files
          ? jsx('div', { role: 'status', style: { color: C.text3, fontSize: 13 }, children: t('sourceLoading') })
          : jsxs('div', { style: { flex: 1, minHeight: 0, display: 'flex', gap: 12 }, children: [
              files.length > 1 ? jsx('nav', { 'aria-label': t('sourceTitle', art.title), style: { width: 200, flexShrink: 0, overflowY: 'auto' }, children: files.map(fileButton) }) : null,
              jsx('pre', {
                tabIndex: 0,
                'aria-label': chosen?.name || '',
                style: { flex: 1, minWidth: 0, margin: 0, padding: 12, overflow: 'auto', borderRadius: C.rMd, border: `1px solid ${C.hair}`, background: C.card,
                  color: chosen?.text == null ? C.text3 : C.fg, fontFamily: 'var(--font-mono, ui-monospace, monospace)', fontSize: 12, lineHeight: 1.5, whiteSpace: 'pre', tabSize: 2, userSelect: 'text' },
                children: chosen ? (chosen.text ?? t('sourceSkipped')) : ''
              })
            ] })
      ]
    })
  })
}

/** A card (memo: a poll or a publish re-renders only the cards whose artifact changed; loadList keeps the
 *  object of an unchanged one). `sort` is a prop so the time shown follows Sort by. */
/** The open comments on a card or a row: the comment icon and their number. */
function CommentCount({ n }) {
  const t = usePluginI18n(ID)
  return jsxs('span', { title: t('openComments', n), style: { color: C.text3, display: 'flex', alignItems: 'center', gap: 3, fontSize: 12 }, children: [jsx(Icon, { name: 'comment', size: 14 }), String(n)] })
}

/** A card's or row's keys while the focus is on it or on one of its buttons (••• and Pin, where a menu closed
 *  with Esc gives it back): Enter on the card itself opens it, the card menu's letters (CARD_KEYS) act as in
 *  the menu. Its open menu and Rename have their own. */
function cardKeyDown(e, ctx, art, { menu, renaming, setMenu, setRenaming, self }) {
  if (renaming || menu) return
  if (e.key === 'Enter') return e.target === self.current ? openOnPage(ctx, art.id) : undefined
  const k = cardKey(e)
  if (!k) return
  e.preventDefault()
  if (k === 'move') setMenu('move')
  else cardAction(ctx, art, k, () => setRenaming(true))
}

/** Right click on a card or row: its menu at the pointer, as Hermes' own rows do (the attribute leaves the
 *  gesture to the row: Hermes' app-wide menu takes every other one). -> the props for the card's outer box. */
function cardContext(setMenu, setAt) {
  return {
    'data-hermes-context-menu-trigger': '',
    onContextMenu: e => {
      e.preventDefault()
      const r = e.currentTarget.getBoundingClientRect()
      setAt({ x: e.clientX - r.left, y: e.clientY - r.top })
      setMenu('main')
    }
  }
}
/** The card menu where the right click was (PopMenu opens 38 px under its box: the box ends at the pointer). */
const atPointer = (at, menu) => jsx('div', { style: { position: 'absolute', left: at.x, top: at.y - 38, width: 0, height: 38, zIndex: 40 }, children: menu })

const Card = memo(function Card({ ctx, art, sort }) {
  const t = usePluginI18n(ID)
  const [menu, setMenu] = useState(false) // false, or the view it opened on: 'main' | 'move'
  const [renaming, setRenaming] = useState(false)
  const [h, hp] = useHover()
  const [f, fp] = useFocusWithin()
  const self = useRef(null) // where the focus goes back when its menu or Rename closes
  const [at, setAt] = useState(null) // the right click that opened its menu (null: the ••• button)
  const menuEl = menu ? jsx(CardMenu, { ctx, art, start: menu, back: self, align: at ? 'left' : 'right', onClose: () => (setMenu(false), setAt(null)), onRename: () => setRenaming(true) }) : null
  return jsxs('div', {
    ...hp,
    ...fp,
    ...cardContext(setMenu, setAt),
    onKeyDown: e => cardKeyDown(e, ctx, art, { menu, renaming, setMenu, setRenaming, self }),
    style: { position: 'relative', display: 'flex' },
    children: [
      jsxs('div', {
        ref: self,
        role: 'button',
        tabIndex: 0,
        className: FOCUS,
        onClick: () => !renaming && openOnPage(ctx, art.id),
        style: {
          ...font, display: 'flex', flexDirection: 'column', flex: 1, minWidth: 0, borderRadius: C.rXl, overflow: 'hidden', padding: 8,
          cursor: 'pointer', textAlign: 'left', background: h ? C.hair : C.card, transition: 'background 140ms ease'
        },
        children: [
          jsx('div', {
            style: { borderRadius: C.rLg, overflow: 'hidden', background: C.bg },
            children: jsx(Thumb, { ctx, art, height: 158 })
          }),
          jsxs('div', {
            style: { display: 'flex', alignItems: 'center', gap: 12, padding: '12px 8px 6px' },
            children: [
              jsx(TypeBadge, { type: art.type }),
              jsxs('div', {
                style: { minWidth: 0, flex: 1 },
                children: [
                  jsx(TitleText, { ctx, art, renaming, setRenaming, back: self, style: { fontSize: 15, fontWeight: 500, color: C.fg, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' } }),
                  jsxs('div', {
                    // On the card's own fill (darker while hovered): the secondary ink keeps 4.5:1 on both.
                    style: { fontSize: 12, color: C.text2, marginTop: 2, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' },
                    children: [[t(`type_${art.type}`) || art.type, art.folder].filter(Boolean).join(' · '),
                      sortTime(art, sort) ? jsx(Ago, { ts: sortTime(art, sort), fmt: s => ` · ${s}` }) : null]
                  })
                ]
              }),
              jsx(DsBadge, { art }),
              art.pinned && !(h || menu) ? jsx('span', { title: t('pinned'), style: { color: C.text3, display: 'flex' }, children: jsx(Icon, { name: 'pin', size: 14 }) }) : null,
              art.comments ? jsx(CommentCount, { n: art.comments }) : null
            ]
          })
        ]
      }),
      // Its buttons on hover, and while the keyboard is in the card (so Tab reaches them).
      h || menu || f
        ? jsxs('div', {
            style: { position: 'absolute', top: 16, right: 16, display: 'flex', gap: 6 },
            children: [
              jsx(OverlayBtn, { icon: 'more', title: t('moreFor', art.title), active: Boolean(menu), onClick: () => (setAt(null), setMenu(menu ? false : 'main')) }),
              jsx(OverlayBtn, { icon: 'pin', title: art.pinned ? t('unpin') : t('pin'), active: art.pinned, onClick: () => patchMeta(ctx, art, { pinned: !art.pinned }) }),
              menu && !at ? jsx('div', { style: { position: 'absolute', right: 0, top: 0 }, children: menuEl }) : null
            ]
          })
        : null,
      menu && at ? atPointer(at, menuEl) : null
    ]
  })
})

/** Which columns a list row (or a trash row) shows in a list w px wide (0: not measured yet), so its title
 *  always keeps room: all ('wide'), without the folder ('mid'), or the title, its marks and the time alone,
 *  closer together ('narrow'). Pure. */
function listCols(w) {
  return !w || w >= 720 ? 'wide' : w >= 560 ? 'mid' : 'narrow'
}

const ListRow = memo(function ListRow({ ctx, art, sort, cols = 'wide' }) {
  const t = usePluginI18n(ID)
  const [h, hp] = useHover()
  const [f, fp] = useFocusWithin()
  const [menu, setMenu] = useState(false) // as a card's
  const [renaming, setRenaming] = useState(false)
  const self = useRef(null)
  const [at, setAt] = useState(null) // as a card's
  const menuEl = menu ? jsx(CardMenu, { ctx, art, start: menu, back: self, align: at ? 'left' : 'right', onClose: () => (setMenu(false), setAt(null)), onRename: () => setRenaming(true) }) : null
  const narrow = cols === 'narrow'
  // Every cell but the title keeps its width (the columns line up row under row); the title takes the rest.
  const cell = { flexShrink: 0, fontSize: 12, color: C.text3, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }
  return jsxs('div', {
    ...hp,
    ...fp,
    ...cardContext(setMenu, setAt),
    onKeyDown: e => cardKeyDown(e, ctx, art, { menu, renaming, setMenu, setRenaming, self }),
    style: { position: 'relative' },
    children: [
      jsxs('div', {
        ref: self,
        role: 'button',
        tabIndex: 0,
        className: FOCUS,
        onClick: () => !renaming && openOnPage(ctx, art.id),
        style: { ...font, display: 'flex', alignItems: 'center', gap: narrow ? 8 : 12, width: '100%', padding: '8px 12px', borderRadius: C.rMd, cursor: 'pointer', background: h ? C.rowHover : 'transparent', boxSizing: 'border-box' },
        children: [
          jsx(TypeBadge, { type: art.type, size: 28 }),
          jsx('div', { style: { flex: 1, minWidth: 0 }, children: jsx(TitleText, { ctx, art, renaming, setRenaming, back: self, style: { fontSize: 14, color: C.fg, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' } }) }),
          narrow ? null : jsx(DsBadge, { art }),
          art.pinned ? jsx('span', { title: t('pinned'), style: { color: C.text3, display: 'flex', flexShrink: 0 }, children: jsx(Icon, { name: 'pin', size: 14 }) }) : null,
          art.comments ? jsx(CommentCount, { n: art.comments }) : null,
          cols === 'wide' ? jsx('span', { style: { ...cell, width: 110 }, children: art.folder || '' }) : null,
          narrow ? null : jsx('span', { style: { ...cell, width: 90 }, children: t(`type_${art.type}`) || art.type }),
          jsx('span', { style: { ...cell, width: narrow ? 44 : 70, textAlign: 'right' }, children: jsx(Ago, { ts: sortTime(art, sort) }) }),
          jsx('span', { style: { width: 30, flexShrink: 0 } })
        ]
      }),
      h || menu || f
        ? jsxs('div', {
            style: { position: 'absolute', top: 6, right: 6 },
            children: [
              jsx(OverlayBtn, { icon: 'more', title: t('moreFor', art.title), active: Boolean(menu), onClick: () => (setAt(null), setMenu(menu ? false : 'main')) }),
              menu && !at ? menuEl : null
            ]
          })
        : null,
      menu && at ? atPointer(at, menuEl) : null
    ]
  })
})

/** One deleted artifact in the trash: type, title, when it was deleted, days left, Restore, and a quiet
 *  Delete forever (an icon) behind the gallery's two-line confirm. */
function TrashRow({ ctx, item, cols = 'wide' }) {
  const t = usePluginI18n(ID)
  const [h, hp] = useHover()
  const [busy, setBusy] = useState(false)
  const [forever, setForever] = useState(false) // the confirm is open
  const cell = { flexShrink: 0, fontSize: 12, color: C.text3, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }
  const narrow = cols === 'narrow'
  return jsxs('div', {
    ...hp,
    style: { ...font, display: 'flex', alignItems: 'center', gap: narrow ? 8 : 12, width: '100%', padding: '6px 6px 6px 12px', borderRadius: C.rMd, background: h ? C.rowHover : 'transparent', boxSizing: 'border-box' },
    children: [
      jsx(TypeBadge, { type: item.type, size: 28 }),
      // A narrow gallery drops the cells beside it (listCols): the title stays readable, when it was deleted and
      // the days left on a second line under it (what the trash is for: how long it is kept).
      narrow
        ? jsxs('div', { style: { flex: 1, minWidth: 0 }, children: [
            jsx('div', { style: { fontSize: 14, color: C.fg, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }, children: item.title }),
            jsxs('div', { title: item.deleted_at ? dateText(item.deleted_at, true) : undefined, style: { ...cell, display: 'block', marginTop: 1 }, children: [
              item.deleted_at ? jsx(Ago, { ts: item.deleted_at, fmt: s => t('deletedAgo', s) }) : null,
              item.deleted_at && item.days_left != null ? ' · ' : null,
              item.days_left == null ? null : t('daysLeft', item.days_left)
            ] })
          ] })
        : jsx('div', { style: { flex: 1, minWidth: 0, fontSize: 14, color: C.fg, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }, children: item.title }),
      narrow ? null : jsx('span', { style: { ...cell, width: 90 }, children: t(`type_${item.type}`) || item.type }),
      cols === 'wide'
        ? jsx('span', {
            title: item.deleted_at ? dateText(item.deleted_at, true) : undefined,
            style: { ...cell, width: 110 },
            children: item.deleted_at ? jsx(Ago, { ts: item.deleted_at, fmt: s => t('deletedAgo', s) }) : ''
          })
        : null,
      narrow ? null : jsx('span', { style: { ...cell, width: 90, textAlign: 'right' }, children: item.days_left == null ? '' : t('daysLeft', item.days_left) }),
      jsx(IconButton, {
        icon: 'history',
        label: narrow ? null : t('restore'),
        title: t('restoreTip', item.title),
        onClick: async () => {
          if (busy) return
          setBusy(true)
          await restoreFromTrash(ctx, item)
          setBusy(false)
        }
      }),
      jsxs('span', { style: { position: 'relative', display: 'flex', flexShrink: 0 }, children: [
        jsx(IconButton, { icon: 'trash', title: t('deleteForeverTip', item.title), active: forever, onClick: () => setForever(!forever) }),
        forever
          ? jsx(PopMenu, {
              align: 'right',
              width: 240,
              onClose: () => setForever(false),
              items: [{
                icon: 'trash',
                label: t('foreverConfirm'),
                sub2: t('foreverConfirmSub'),
                danger: true,
                onClick: async () => {
                  setForever(false)
                  if (busy) return
                  setBusy(true)
                  await deleteFromTrash(ctx, item)
                  setBusy(false)
                }
              }]
            })
          : null
      ] })
    ]
  })
}

/** The time a card shows under Sort by: created, last edited (also under Name), or last opened. */
function sortTime(a, sort) {
  if (sort === 'created') return a.created || 0
  if (sort === 'edited' || sort === 'name') return a.updated || a.created || 0
  return a.opened || a.updated || a.created || 0
}
const SORTS = ['opened', 'edited', 'created', 'name']
const SORT_LABELS = { opened: 'lastOpened', edited: 'lastEdited', created: 'sortCreated', name: 'sortName' }
/** The gallery's order: by name A to Z, else newest first by the sort's time. */
function sortArts(list, sort) {
  if (sort === 'name') return [...list].sort((a, b) => a.title.localeCompare(b.title, undefined, { numeric: true, sensitivity: 'base' }))
  return [...list].sort((a, b) => sortTime(b, sort) - sortTime(a, sort))
}
const DAY = 86400
function inDate(a, when) {
  if (when === 'any') return true
  const at = a.opened || a.updated || 0
  const start = new Date(); start.setHours(0, 0, 0, 0)
  const today = start.getTime() / 1000
  if (when === 'today') return at >= today
  if (when === 'yesterday') return at >= today - DAY && at < today
  return at >= Date.now() / 1000 - (when === '7d' ? 7 : 30) * DAY
}
// The Type filter's rows, each under the name its cards wear (type_*); "Other" only while something is of
// none of them (an artifact of a type this half does not know yet).
const TYPE_KEYS = ['doc', 'sheet', 'board', 'slides', 'design', 'model', 'design-system', 'dashboard', 'motion', 'page']

/** Filter and sort: Sort by, Type (with counts), Date opened, Pinned. */
function FilterMenu({ ctx, onClose }) {
  const t = usePluginI18n(ID)
  const sort = useValue($sort)
  const types = useValue($types)
  const date = useValue($date)
  const pinned = useValue($pinnedOnly)
  const list = useValue($list)
  const [view, setView] = useState('main')
  // A submenu's first row names it (and takes you back): Sort by, Type, Date opened.
  const back = { icon: 'back', label: t({ sort: 'sortBy', type: 'typeF', date: 'dateOpened' }[view] || 'filterSort'), onClick: () => setView('main') }
  const DATES = [['any', t('anyTime')], ['today', t('today')], ['yesterday', t('yesterday')], ['7d', t('past7')], ['30d', t('past30')]]
  if (view === 'sort')
    return jsx(PopMenu, { onClose, align: 'right', items: [back, { sep: true }, ...SORTS.map(k => ({ key: k, label: t(SORT_LABELS[k]), checked: sort === k, onClick: () => ($sort.set(k), ctx.storage.set('sort', k), setView('main')) }))] })
  if (view === 'type') {
    const count = k => list.filter(a => (k === 'other' ? !TYPE_KEYS.includes(a.type) : a.type === k)).length
    const toggle = k => () => $types.set(types.includes(k) ? types.filter(x => x !== k) : [...types, k])
    return jsx(PopMenu, {
      onClose,
      align: 'right',
      items: [back, { sep: true }, ...[...TYPE_KEYS, ...(count('other') || types.includes('other') ? ['other'] : [])].map(k =>({ key: k, label: k === 'other' ? t('other') : t(`type_${k}`), box: true, checked: types.includes(k), right: String(count(k)), onClick: toggle(k) }))]
    })
  }
  if (view === 'date')
    return jsx(PopMenu, { onClose, align: 'right', items: [back, { sep: true }, ...DATES.map(([k, l]) => ({ key: k, label: l, checked: date === k, onClick: () => ($date.set(k), setView('main')) }))] })
  return jsx(PopMenu, {
    onClose,
    align: 'right',
    width: 270,
    items: [
      { icon: 'sort', label: t('sortBy'), right: t(SORT_LABELS[sort]), sub: true, onClick: () => setView('sort') },
      { sep: true },
      { icon: 'filter', label: t('typeF'), right: types.length ? String(types.length) : t('any'), sub: true, onClick: () => setView('type') },
      { icon: 'history', label: t('dateOpened'), right: DATES.find(d => d[0] === date)[1], sub: true, onClick: () => setView('date') },
      { sep: true },
      { icon: 'pin', label: t('pinnedF'), box: true, checked: pinned, onClick: () => $pinnedOnly.set(!pinned) },
      ...(filterCount(types, date, pinned) ? [{ sep: true }, { icon: 'close', label: t('clearFilters', filterCount(types, date, pinned)), onClick: () => (clearFilters(), onClose()) }] : [])
    ]
  })
}

/** How many filter values are on (each type ticked, Date opened, Pinned only: Doc + Sheet is 2), and the
 *  reset of them all. */
const filterCount = (types, date, pinned) => types.length + (date !== 'any' ? 1 : 0) + (pinned ? 1 : 0)
function clearFilters() {
  $types.set([])
  $date.set('any')
  $pinnedOnly.set(false)
}

const FOLDER_MAX = 40 // a folder's name at most (api.py FOLDER_MAX): its chip is cut shorter still (FOLDER_CHIP)
const FOLDER_CHIP = 160 // a folder chip's widest, its name cut with an ellipsis (the whole name in its tooltip)

/** New: a chat, a folder, or one of each type. */
function NewMenu({ ctx, onClose }) {
  const t = usePluginI18n(ID)
  const [naming, setNaming] = useState(false)
  const [name, setName] = useState('')
  if (naming)
    return jsx(PopMenu, {
      onClose,
      align: 'right',
      items: [
        { input: true, key: 'n', value: name, placeholder: t('newFolder'), onChange: setName, onEnter: async () => {
          const n = name.trim()
          if (!n) return
          if (n.length > FOLDER_MAX) return toast(t('folderTooLong', FOLDER_MAX), 'error') // the name stays to shorten
          onClose()
          await ctx.rest('/folders', { method: 'POST', body: { name: n } }).catch(e => toast(errText(e), 'error'))
          await refresh(ctx)
          showFolder(n)
        } }
      ]
    })
  return jsx(PopMenu, {
    onClose,
    align: 'right',
    width: 220,
    items: [
      { icon: 'comment', label: t('chatNew'), onClick: () => (onClose(), host.newChat()) },
      { icon: 'folder', label: t('folder'), onClick: () => setNaming(true) },
      { sep: true },
      ...NEW_KINDS.map(k => ({ key: k, icon: k === 'page' ? 'code' : TYPE_ICON[k], label: t(`tile_${k}`), onClick: () => (onClose(), startNew(ctx, k)) }))
    ]
  })
}
/** A folder's menu (its chip's chevron, or a right click on it): Rename, and Delete folder, which moves what is
 *  in it to No folder (asked first when something is). */
function FolderMenu({ ctx, name, count, onClose }) {
  const t = usePluginI18n(ID)
  const [renaming, setRenaming] = useState(false)
  const [q, setQ] = useState(name)
  const [confirm, setConfirm] = useState(false)
  if (renaming)
    return jsx(PopMenu, {
      onClose,
      items: [
        { input: true, key: 'r', value: q, placeholder: t('folderRename'), onChange: setQ, onEnter: async () => {
          const n = q.trim()
          if (n.length > FOLDER_MAX) return toast(t('folderTooLong', FOLDER_MAX), 'error') // the name stays to shorten
          onClose()
          if (!n || n === name) return
          try {
            await ctx.rest('/folders', { method: 'POST', body: { name, rename: n } })
            await refresh(ctx)
            showFolder(n)
          } catch (e) {
            toast(errText(e), 'error')
          }
        } }
      ]
    })
  return jsx(PopMenu, {
    onClose,
    width: 260,
    items: [
      { icon: 'pencil', label: t('rename'), onClick: () => setRenaming(true) },
      { sep: true },
      {
        icon: 'trash',
        label: confirm ? t('folderDelConfirm') : t('folderDelete'),
        sub2: confirm ? t('folderDelConfirmSub', count) : '',
        danger: true,
        onClick: async () => {
          if (count && !confirm) return setConfirm(true)
          onClose()
          try {
            await ctx.rest('/folders', { method: 'POST', body: { name, delete: true } })
            if ($folder.get() === name) showFolder(null)
            await refresh(ctx)
            toast(t('folderDeleted', name))
          } catch (e) {
            toast(errText(e), 'error')
          }
        }
      }
    ]
  })
}

/** A folder's chip: shows the folder; the folder shown opens its menu on a press (its chevron says so), any
 *  folder's on a right click. */
function FolderChip({ ctx, name, active, count }) {
  const t = usePluginI18n(ID)
  const [menu, setMenu] = useState(null) // its left in the toolbar while its menu is open
  const ref = useRef(null)
  // The menu hangs from the chips' row (CHIP_BAR), not from inside it: that scrolls, and would cut it.
  const open = () => {
    const el = ref.current, bar = el?.closest(`[${CHIP_BAR}]`)
    setMenu(el && bar ? el.getBoundingClientRect().left - bar.getBoundingClientRect().left : 0)
  }
  return jsxs('div', {
    ref,
    onContextMenu: e => (e.preventDefault(), open()),
    style: { display: 'flex', flexShrink: 0 },
    children: [
      jsx(Chip, { label: name, max: FOLDER_CHIP, active, more: active ? t('folderMore', name) : null, onClick: () => (!active ? showFolder(name) : menu == null ? open() : setMenu(null)) }),
      menu != null ? jsx('div', { style: { position: 'absolute', left: menu, top: 0 }, children: jsx(FolderMenu, { ctx, name, count, onClose: () => setMenu(null) }) }) : null
    ]
  })
}

const CHIP_BAR = 'data-chip-bar' // the folder chips' row: their menus hang from it
const CHIP_FADE = 24 // the fade over a cut end of the chips' row
/** The folder chips in one row that scrolls sideways when they do not fit (as Hermes' own tab and profile rows:
 *  no scrollbar, a cut end faded, the wheel scrolls it), the chip shown kept in sight. */
function ChipRow({ children, shown, contentRef = null }) {
  const ref = useRef(null)
  const [ends, setEnds] = useState([false, false]) // chips past the left end, the right end
  useLayoutEffect(() => {
    const el = ref.current
    if (!el) return undefined
    const measure = () => setEnds(e => {
      const n = [el.scrollLeft > 1, el.scrollLeft + el.clientWidth < el.scrollWidth - 1]
      return n[0] === e[0] && n[1] === e[1] ? e : n
    })
    const wheel = e => {
      if (el.scrollWidth <= el.clientWidth + 1 || Math.abs(e.deltaX) > Math.abs(e.deltaY)) return
      e.preventDefault()
      el.scrollLeft += e.deltaY
    }
    measure()
    el.addEventListener('scroll', measure)
    el.addEventListener('wheel', wheel, { passive: false })
    let ro = null
    try { ro = new ResizeObserver(measure); ro.observe(el); if (el.firstElementChild) ro.observe(el.firstElementChild) } catch {}
    return () => { el.removeEventListener('scroll', measure); el.removeEventListener('wheel', wheel); ro?.disconnect() }
  }, [])
  // The chip shown, scrolled into sight clear of the faded ends (CHIP_FADE): never under a fade; one too wide
  // for the room between them is centred (both ends cut alike).
  useLayoutEffect(() => {
    const el = ref.current, chip = el?.querySelector('[aria-pressed="true"]')
    if (!chip) return
    const s = el.getBoundingClientRect(), c = chip.getBoundingClientRect()
    if (c.width > s.width - 2 * CHIP_FADE) el.scrollLeft += (c.left + c.right - s.left - s.right) / 2
    else if (c.left < s.left + CHIP_FADE) el.scrollLeft -= s.left + CHIP_FADE - c.left
    else if (c.right > s.right - CHIP_FADE) el.scrollLeft += c.right - (s.right - CHIP_FADE)
  }, [shown])
  const fade = side => jsx('div', { style: { position: 'absolute', top: 0, bottom: 0, [side]: 0, width: CHIP_FADE, pointerEvents: 'none', background: `linear-gradient(to ${side === 'left' ? 'right' : 'left'}, ${C.bg}, transparent)` } })
  // Not itself the scroller: a folder's menu hangs from here (CHIP_BAR) and is not cut by the scrolling row.
  return jsxs('div', {
    [CHIP_BAR]: '',
    style: { position: 'relative', display: 'flex', minWidth: 56, flex: '0 1000 auto' },
    children: [
      jsx('div', {
        ref,
        style: { display: 'flex', alignItems: 'center', flex: '1 1 auto', minWidth: 0, overflowX: 'auto', overflowY: 'hidden', scrollbarWidth: 'none' },
        children: jsx('div', { ref: contentRef, style: { display: 'flex', alignItems: 'center', gap: 4, flexShrink: 0 }, children })
      }),
      ends[0] ? fade('left') : null,
      ends[1] ? fade('right') : null
    ]
  })
}

const VERSION_RE = /^[0-9A-Za-z.+-]{1,40}$/
// The roles hermes_artifacts/running.py records, each with its own advice.
const ROLE_NOTICE = { gateway: 'versionRestartGateway', serve: 'versionRestartServe', 'compute-host': 'versionRestartCompute',
  'plugin-host': 'versionRestartWorker', cli: 'versionRestartCli' }
function compareVersions(a, b) {
  const x = a.match(/\d+/g) || [], y = b.match(/\d+/g) || []
  for (let i = 0; i < Math.max(x.length, y.length); i++) {
    const d = Number(x[i] || 0) - Number(y[i] || 0)
    if (d) return d < 0 ? -1 : 1
  }
  return 0
}
/** What the gallery's version notice says, or null when the server and this Desktop half agree.
 *  {id, key, args}. A server process still running older code than its files comes first (disable and
 *  enable the plugin there, a restart only if that does not take; only then is the version on disk the
 *  server's); else the side that is older. */
function versionNotice(server, mine = PLUGIN_VERSION) {
  if (!server || typeof server !== 'object') return null
  const ok = v => typeof v === 'string' && VERSION_RE.test(v)
  const note = (key, ...args) => ({ id: [key, ...args].join(' '), key, args })
  if (server.stale === true && ok(server.loaded) && ok(server.disk)) {
    // Name the process that is behind, so the advice fits it (hermes gateway restart misses the backend
    // Desktop connects to; the compute host takes no reload, only a restart); several: one line for all.
    const behind = (Array.isArray(server.processes) ? server.processes : [])
      .filter(x => x && typeof x.role === 'string' && Object.hasOwn(ROLE_NOTICE, x.role) && ok(x.version) && x.version !== server.disk)
    if (behind.length > 1) return note('versionRestartMany', behind.length, server.loaded, server.disk)
    if (behind.length === 1) return note(ROLE_NOTICE[behind[0].role], behind[0].version, server.disk, behind[0].role)
    return note('versionRestart', server.loaded, server.disk)
  }
  const theirs = ok(server.disk) ? server.disk : ok(server.loaded) ? server.loaded : null
  if (!theirs || theirs === mine) return null
  return compareVersions(theirs, mine) < 0 ? note('versionServerOlder', theirs, mine) : note('versionDesktopOlder', mine, theirs)
}

/** One line under the gallery's title while the versions disagree. Its x hides it for this run of the
 *  app; the next start shows it again if it still holds (a new mismatch shows at once). */
function VersionNotice() {
  const t = usePluginI18n(ID)
  const n = versionNotice(useValue($server))
  const closed = useValue($versionClosed)
  if (!n || closed === n.id) return null
  return jsxs('div', {
    role: 'status',
    style: { display: 'flex', alignItems: 'flex-start', gap: 8, margin: '-8px 0 22px', fontSize: 14, lineHeight: 1.5, color: C.text2 },
    children: [
      jsx('div', { style: { flex: 1, minWidth: 0, paddingTop: 4 }, children: t(n.key, ...n.args) }),
      jsx(IconButton, { icon: 'close', title: t('versionHide'), onClick: () => $versionClosed.set(n.id) })
    ]
  })
}

// Keep labels, keyboard order and the New menu in sync. The host owns the
// colour scale, so changing palette also updates tiles already on screen.
const TILE_TONES = {
  doc: 'blue', slides: 'orange', sheet: 'green', design: 'purple', dashboard: 'red',
  board: 'yellow', motion: 'cyan', model: 'purple', 'design-system': 'blue', page: 'cyan'
}
const NEW_KINDS = Object.keys(TILE_TONES)
const GALLERY_PAD = 28 // the gallery's side padding
const SEARCH_MIN = 160 // the search field on the toolbar's row gives way down to this

function Gallery({ ctx, pageRef }) {
  const t = usePluginI18n(ID)
  const list = useValue($list)
  const err = useValue($error)
  const query = useValue($query)
  const sort = useValue($sort)
  const types = useValue($types)
  const date = useValue($date)
  const pinnedOnly = useValue($pinnedOnly)
  const folder = useValue($folder)
  const folders = useValue($folders)
  const layout = useValue($layout)
  const trash = useValue($trash)
  const trashDays = useValue($trashDays)
  const inTrash = useValue($trashOpen) && trash.length > 0
  const [searching, setSearching] = useState(Boolean(query))
  const [open, setOpen] = useState(null) // 'filter' | 'new'
  // The rows' columns follow the list's width (its box less the padding).
  const content = useRef(null)
  const barW = Math.max(0, useWidth(content) - 2 * GALLERY_PAD)
  const cols = listCols(barW)
  const field = useRef(null)

  const q = query.trim().toLowerCase()
  const inView = list
    .filter(a => !folder || a.folder === folder)
    .filter(a => !pinnedOnly || a.pinned)
    .filter(a => !types.length || types.includes(TYPE_KEYS.includes(a.type) ? a.type : 'other'))
    .filter(a => inDate(a, date))
  const shown = sortArts(inView.filter(a => !q || `${a.title} ${a.description || ''} ${a.type} ${a.folder || ''}`.toLowerCase().includes(q)), sort)
  const filtered = Boolean(types.length || date !== 'any' || pinnedOnly)

  const trashShown = trash.filter(x => !q || `${x.title} ${x.type}`.toLowerCase().includes(q))
  // The search narrows whichever list is shown (the trash too, as Hermes' own search narrows every list under
  // it): while it hides something, a line says so and clears it.
  const [seen, all] = inTrash ? [trashShown.length, trash.length] : [shown.length, inView.length]
  const searchNote = q && seen < all && seen > 0 // none left: the empty list says so (noMatch)
    ? jsxs('div', {
        role: 'status',
        style: { display: 'flex', alignItems: 'center', flexWrap: 'wrap', gap: 8, marginBottom: 12, fontSize: 13, color: C.text2 },
        children: [
          jsx('span', { style: { minWidth: 0, overflowWrap: 'anywhere' }, children: t('searchNote', seen, all, query.trim()) }),
          jsx(IconButton, { icon: 'close', label: t('clearSearch'), title: t('clearSearch'), onClick: () => ($query.set(''), setSearching(false)) })
        ]
      })
    : null
  // Nothing left to show: Hermes' empty list, centred (its words, and Clear search when a search hid it all).
  const noMatch = jsxs('div', {
    style: { display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 10, padding: '48px 16px', textAlign: 'center', fontSize: 13, color: C.text2 },
    children: [
      jsx('div', { children: t('noMatch') }),
      q ? jsx(IconButton, { icon: 'close', label: t('clearSearch'), title: t('clearSearch'), onClick: () => ($query.set(''), setSearching(false)) }) : null
    ]
  })

  // The search field: on the toolbar's row while every folder chip stays whole beside it (at SEARCH_MIN) and the
  // other tools, measured; else on its own row under it (the toolbar stays one row, its search button pressed
  // meanwhile). V6d: a fixed 560 px put it inline at ~900 px windows with the Trash chip cut off, no fade over it.
  // Inline, the field is as wide as that room (up to 240 px): it gives way before the chips do.
  const chipsRef = useRef(null), toolsRef = useRef(null)
  const [fieldRoom, setFieldRoom] = useState(240)
  useLayoutEffect(() => {
    const chips = chipsRef.current, tools = toolsRef.current
    if (!chips || !tools || tools.children.length < 2) return
    const rest = [...tools.children].slice(1), a = rest[0].getBoundingClientRect(), b = rest[rest.length - 1].getBoundingClientRect()
    const room = Math.min(240, Math.floor(barW - chips.scrollWidth - 8 - (b.right - a.left)))
    if (room !== fieldRoom) setFieldRoom(room)
  })
  const searchBelow = barW > 0 && fieldRoom < SEARCH_MIN
  const searchField = searching
    ? jsx('input', {
        ref: field,
        autoFocus: true,
        value: query,
        placeholder: t('searchArtifacts'),
        onChange: e => $query.set(e.target.value),
        onBlur: () => !query && setSearching(false),
        onKeyDown: e => e.key === 'Escape' && ($query.set(''), setSearching(false)),
        'aria-label': t('searchArtifacts'),
        className: INPUT,
        // As wide as the room beside the whole chips, at most 240 px. On its own row: the whole width.
        style: { ...font, boxSizing: 'border-box', height: 30, ...(searchBelow ? { width: '100%' } : { width: fieldRoom, flex: 'none' }), padding: '0 12px', borderWidth: 1, borderStyle: 'solid', color: C.fg, fontSize: 13 }
      })
    : null

  const body = err
    ? jsx('p', { style: { fontSize: 13, color: C.text3 }, children: t('backendDown', err) })
    : inTrash
      ? jsxs(Fragment, { children: [
          jsx('div', { style: { fontSize: 14, color: C.text2, marginBottom: 12 }, children: t('trashNote', trashDays) }),
          searchNote,
          trashShown.length === 0
            ? noMatch
            : jsx('div', { style: { display: 'flex', flexDirection: 'column', gap: 2 }, children: trashShown.map(x => jsx(TrashRow, { ctx, item: x, cols }, x.name)) })
        ] })
    : list.length === 0
      ? jsx('p', { style: { fontSize: 13, color: C.text2 }, children: t('empty') })
      : jsxs(Fragment, { children: [
          searchNote,
          shown.length === 0
            ? noMatch
            : layout === 'grid'
              ? jsx('div', { style: { display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(260px, 1fr))', gap: 20 }, children: shown.map(a => jsx(Card, { ctx, art: a, sort }, a.id)) })
              : jsx('div', { style: { display: 'flex', flexDirection: 'column', gap: 2 }, children: shown.map(a => jsx(ListRow, { ctx, art: a, sort, cols }, a.id)) })
        ] })

  return jsxs('div', {
    style: { display: 'flex', flexDirection: 'column', height: '100%', minHeight: 0 },
    children: [
      jsx('div', {
        // The scrollbar's gutter is kept whether or not the list overflows: Trash, All, grid and list do not
        // shift the page sideways when a scrollbar comes or goes.
        style: { flex: 1, minHeight: 0, overflowY: 'auto', scrollbarGutter: 'stable' },
        children: jsxs('div', {
          ref: content,
          style: { maxWidth: 1180, margin: '0 auto', padding: `28px ${GALLERY_PAD}px 40px` },
          children: [
            jsx('h1', { style: { margin: '0 0 22px', fontSize: 28, lineHeight: 1.25, fontWeight: 600, letterSpacing: '-0.02em', color: C.fg }, children: t('title') }),
            jsx(VersionNotice, {}),
            // The toolbar, one row at every width: the folders on the left (a row that scrolls sideways when
            // they do not fit: ChipRow), the tools on the right, whole.
            jsxs('div', {
              style: { display: 'flex', alignItems: 'center', gap: 4, marginBottom: searching && searchBelow ? 8 : 26 },
              children: [
                jsx(ChipRow, {
                  shown: `${folder}:${inTrash}`,
                  contentRef: chipsRef,
                  children: [
                    jsx(Chip, { label: t('all'), active: !folder && !inTrash, onClick: () => showFolder(null) }),
                    ...folders.map(f => jsx(FolderChip, { ctx, name: f, active: folder === f && !inTrash, count: list.filter(a => a.folder === f).length }, f)),
                    trash.length
                      ? jsx(Chip, { label: t('trashChip', trash.length), active: inTrash, onClick: () => ($trashOpen.set(true), loadTrash(ctx)) })
                      : null,
                    // A filter on: says so where the folders are, and takes them all off.
                    filtered && !inTrash
                      ? jsx(IconButton, { icon: 'close', label: t('clearFilters', filterCount(types, date, pinnedOnly)), title: t('clearFiltersTip'), onClick: clearFilters })
                      : null
                  ]
                }),
                jsxs('div', {
                  ref: toolsRef,
                  style: { display: 'flex', alignItems: 'center', justifyContent: 'flex-end', gap: 4, flex: '0 1 auto', minWidth: 0, marginLeft: 'auto' },
                  children: [
                    searching && !searchBelow
                      ? searchField
                      : jsx(IconButton, { icon: 'search', title: t('searchArtifacts'), active: searching, pressed: searching, onClick: () => (searching ? field.current?.focus() : setSearching(true)) }),
                    jsxs('div', {
                      style: { position: 'relative' },
                      children: [
                        jsx(IconButton, { icon: 'sort', title: t('filterSort'), active: open === 'filter' || filtered, pressed: filtered, onClick: () => setOpen(open === 'filter' ? null : 'filter') }),
                        open === 'filter' ? jsx(FilterMenu, { ctx, onClose: () => setOpen(null) }) : null
                      ]
                    }),
                    jsx(IconButton, {
                      icon: layout === 'grid' ? 'list' : 'grid',
                      title: layout === 'grid' ? t('listView') : t('gridView'),
                      onClick: () => {
                        const next = layout === 'grid' ? 'list' : 'grid'
                        $layout.set(next)
                        ctx.storage.set('layout', next)
                      }
                    }),
                    jsxs('div', {
                      style: { position: 'relative' },
                      children: [
                        jsx(IconButton, { icon: 'plus', title: t('newMenu'), active: open === 'new', onClick: () => setOpen(open === 'new' ? null : 'new') }),
                        open === 'new' ? jsx(NewMenu, { ctx, onClose: () => setOpen(null) }) : null
                      ]
                    })
                  ]
                })
              ]
            }),
            searching && searchBelow ? jsx('div', { style: { display: 'flex', marginBottom: 26 }, children: searchField }) : null,
            // While a search is on, its results come first (the tiles would push them below the window).
            inTrash || q ? null : jsx('div', { style: { fontSize: 14, color: C.text2, marginBottom: 12 }, children: t('makeNew') }),
            inTrash || q
              ? null
              : jsx('div', {
                  // As the cards under it: the row fills the width (tiles of 136 px and up), so its right edge
                  // is the toolbar's at every width, not ragged.
                  style: { display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(136px, 1fr))', gap: 14, marginBottom: 34 },
                  children: NEW_KINDS.map(k => jsx(NewTile, { ctx, kind: k }, k))
                }),
            body
          ]
        })
      }),
      jsx('div', {
        style: { flexShrink: 0, display: 'flex' },
        children: jsx(RowButton, {
          label: t('sessionFiles'),
          title: t('sessionFilesTip'),
          onClick: e => {
            const row = e.currentTarget.getBoundingClientRect()
            const page = pageRef.current?.getBoundingClientRect() ?? row
            $backSpot.set({ left: page.left, bottom: window.innerHeight - row.bottom, width: page.width })
            ctx.storage.set('backSpot', $backSpot.get())
            host.navigate(CORE_KEEP)
          }
        })
      })
    ]
  })
}

// ---------------------------------------------------------------- viewer

/** Whether Hermes is running a turn in a chat this Desktop has (the focused one, a draft, any other), and for
 *  how long (age ms; null: it was running before the plugin loaded). Every open page hears it ("run"), so its
 *  "Hermes is working" mark lasts while a run that changed it is in flight and ends with that run: done,
 *  failed or stopped (kit.hermesWork). */
let runSince = null
let runWatch = null
const runOn = () => Boolean(host.state?.busy?.get?.()) || Object.values(host.state?.busyBySession?.get?.() || {}).some(Boolean)
const runInfo = () => { const on = runOn(); return { on, age: on && runSince !== null ? Date.now() - runSince : null } }
function watchRun() {
  if (runWatch) return runWatch
  let was = runOn()
  const check = () => {
    const on = runOn()
    if (on === was) return
    was = on
    runSince = on ? Date.now() : null
    const info = runInfo()
    themePorts.forEach(ref => postToPage(ref, 'run', info))
  }
  const offs = [host.state?.busy?.listen?.(check), host.state?.busyBySession?.listen?.(check)].filter(f => typeof f === 'function')
  runWatch = () => { offs.forEach(f => f()); runWatch = null; runSince = null }
  return runWatch
}

/** Open artifact pages follow a theme or skin change at once: Hermes paints a theme on the root element
 *  (its style and data-hermes-* attributes) and a skin's <style> in <head>; both are only read here, and
 *  when the resolved theme differs, every open page gets it again. */
const themePorts = new Set() // every mounted page's port: the theme and Hermes' runs reach them all
/** A button of the plugin's that a press focused keeps no ring after Esc (V6h: one clicked, then Esc, rang as if
 *  the keyboard had reached it); one the keyboard reached keeps its focus and its ring. Every page does the same
 *  (bridge.js). Returns its disposer. */
function watchPressFocus(ctx) {
  let pressed = null, focus = null
  const offs = [
    listen(ctx, document, 'pointerdown', e => {
      pressed = e.target
      const a = document.activeElement // pressed again where it already is: by a press now
      if (a && a !== document.body && a.contains?.(e.target) && a.closest?.(`[${CHAT_ROOT}]`)) focus = a
    }, true),
    listen(ctx, document, 'focusin', e => { focus = pressed && e.target?.contains?.(pressed) && e.target.closest?.(`[${CHAT_ROOT}]`) ? e.target : null; pressed = null }, true),
    listen(ctx, document, 'keydown', e => {
      const a = focus
      if (e.key !== 'Escape' || !a || document.activeElement !== a || !(a instanceof HTMLButtonElement)) return
      later(ctx, () => { if (document.activeElement === a) a.blur() }, 0)
    }, true)
  ]
  return () => offs.forEach(off => off?.())
}

let themeWatch = null
let unwatchTheme = () => {}
function watchTheme() {
  if (themeWatch || typeof MutationObserver === 'undefined') return
  let last = '', stop = null
  const check = () => {
    stop = null
    const theme = { mode: hostMode(), vars: hostTheme() }
    const key = JSON.stringify(theme)
    if (key === last) return
    last = key
    // Thumbnails have no bridge. Rebuild only nearby HTML previews through
    // the existing bounded queue. Static pictures and open editors stay put.
    thumbTheme = null
    $thumbRevision.set($thumbRevision.get() + 1)
    themePorts.forEach(ref => postToPage(ref, 'theme', theme))
  }
  const soon = () => { if (!stop) stop = later(CTX, check, 120) }
  themeWatch = new MutationObserver(soon)
  themeWatch.observe(document.documentElement, { attributes: true })
  themeWatch.observe(document.head, { childList: true, subtree: true, characterData: true })
  const mq = window.matchMedia?.('(prefers-color-scheme: dark)')
  const offMq = mq?.addEventListener ? listen(CTX, mq, 'change', soon) : null
  last = JSON.stringify({ mode: hostMode(), vars: hostTheme() })
  unwatchTheme = () => {
    themeWatch?.disconnect()
    themeWatch = null
    stop?.()
    offMq?.()
    unwatchTheme = () => {}
  }
}

// ---------------------------------------------------------------- frames: two at a swap, the heartbeat, reports
// A new version loads out of sight while the one on screen stays; it is shown once its page says ready
// (bridge.js, protocol 3), also when it threw while starting (a quiet band says so). Only a version that
// threw and drew nothing, or said nothing in time, is not swapped in: the old one stays and the band offers
// "Show vN". The shown page's heartbeat ("alive" every 2 s) tells a hung page from a slow one.

const PROTOCOL = 3 // the port's v: 3 asks the page for "alive" (a page that says hello with less sends no ready)
const PICK_ACK = 4 // a page that says hello with this or more says when picking is on ("pick-ready")
const FRAME_TAKES_TRIES = 120 // animation frames a pick-ready waits for its frame to take presses (shown, not inert)
const SWAP_WAIT_MS = 10000 // the wait for ready, counted while in sight from the frame's hello (or WAIT_START_MS)
const WAIT_START_MS = 10000 // a frame that never says hello: its wait starts this long (in sight) after it loads
const TICK_MS = 1000 // the host's own tick for the wait and the heartbeat
const BEAT_MS = 2000 // the page's "alive" period (bridge.js)
const STALL_BAND_MS = 8000 // no beat this long while in sight: the band (three missed beats and some)
const STALL_REPORT_MS = 20000 // ...and this long: reported to the server (heavy work blocks for seconds; that is no hang)
const REPORT_GAP_MS = 1000 // at most one report a second per artifact
// A frame that was on screen and goes (a swap, another artifact, Reload, the pane closed) leaves the screen at
// once, but its port keeps serving this long: what its page sends while unloading (its pagehide: a doc's last
// save, the bridge's last diag) still arrives and is applied. A frame never shown gets no such time.
const CLOSE_GRACE_MS = 2000
// ...except what would steer the viewer or open a dialog for a page no longer there.
const GRACE_REFUSED = new Set(['navigate', 'showVersion', 'present', 'connectors', 'allowlist', 'chrome', 'view',
  'send', 'ask', 'ask.open', 'sample', 'download', 'dataset.approve', 'dataset.test', 'notify', 'link', 'mp4.start'])
const LIVE_TYPES = new Set(['doc', 'sheet', 'board']) // their frame is the live doc itself: no second one

// What a frame out of sight may do at once (bridge.js ops): reads, and what its page needs to draw itself
// (live data, a library, a design system), and its own findings (report, like diag). Everything else, also
// an op this list does not know, waits until the frame is shown and is dropped with it if it never is:
// save, storage.set, preview.set, view, send, ask, download, navigate, present, showVersion, connectors,
// allowlist, history.restore, doc.* / sheet.* / board.* edits, asks and restores, dataset.approve / decline /
// test / edit, ds.default. chrome is answered at once and takes effect when the frame is shown; notify is
// answered at once and shown only by a frame in sight.
const PASS_OPS = new Set(['storage.get', 'storage.list', 'vendor', 'ds.get', 'chrome', 'notify', 'report', 'files.list', 'files.read',
  'history.list', 'history.diff', 'doc.read', 'doc.history', 'doc.at', 'doc.file', 'sheet.read', 'sheet.history', 'sheet.at',
  'board.read', 'board.history', 'board.at', 'dataset.run', 'dataset.call', 'dataset.history'])

// A connection that dropped before its answer (a reset, a socket closed): Hermes' transport never resends a POST
// whose body went out, so whether the gateway applied the op is unknown. An HTTP answer starts "<status>:".
const DROPPED = /\b(?:ECONNRESET|EPIPE|ETIMEDOUT)\b|socket hang up/i

/** Whether an edit (doc.edit, sheet.edit, board.edit) holds the op named kind. */
function editHolds(op, a, kind) {
  return /^(doc|sheet|board)\.edit$/.test(op) && Array.isArray(a?.ops) && a.ops.some(x => x?.op === kind)
}
/** Whether a page's op brings back an earlier state: its own op, or one inside an edit. */
function restores(op, a) {
  return /^(history|doc|sheet|board)\.restore$/.test(op) || editHolds(op, a, 'restore')
}

/** A write the gateway applies at most once when it comes again: a save on its base version (one that landed
 *  answers with that version, api.py), a doc or board edit under its client ids (docs.py; boards.py, which reads
 *  the first op's), a board's restore under its own. Sheet edits are not. */
function resendable(op, a) {
  const cid = x => typeof x?.cid === 'string' && x.cid.trim() !== ''
  if (op === 'save') return Boolean(a?.base_version)
  if (op === 'board.restore') return cid(a)
  if (!Array.isArray(a?.ops)) return false
  if (op === 'board.edit') return cid(a.ops[0]) && !editHolds(op, a, 'restore')
  if (op !== 'doc.edit') return false
  const batch = a.ops.length === 1 && a.ops[0]?.op === 'batch' ? a.ops[0].entries : null
  return batch ? Array.isArray(batch) && batch.length > 0 && batch.every(cid) : a.ops.some(cid)
}

const LIVE_OPS = new Set(['dataset.run', 'dataset.call', 'dataset.test'])
const LIVE_WAIT_MS = 330000 // the longest a query may take (live.py: 3 minutes of asking again, then a 2-minute call)

/** This plugin's RPC methods on the agent ctx.rest reaches now (both follow focusedSessionOwner). */
function agentRpc() {
  const owner = host.state.focusedSessionOwner?.get?.()
  return (name, params) => {
    const method = `plugin.${ID}.${name}`
    if (!owner?.connectionId || typeof host.requestProfile !== 'function') return host.request(method, owner?.profile ? { ...params, profile: owner.profile } : params)
    return host.requestProfile({ connectionId: owner.connectionId, mode: owner.connectionId === 'local' ? 'local' : 'remote', profile: owner.profile, targetProfile: owner.profile }, method, params)
  }
}

/** A live query whose HTTP answer was no_ctx (live.py), run where Hermes did load the plugin (live_rpc.py). `home`
 *  names the profile that answered: any other one refuses. When it can't start, the page gets the HTTP answer. */
async function liveOverRpc(rpc, aid, op, args, { no_ctx: home, ...answer }) {
  let job
  try {
    job = (await rpc('dataset.start', { artifact: aid, op, args, home })).job
  } catch {
    return answer
  }
  const until = Date.now() + LIVE_WAIT_MS
  for (let gap = 100; Date.now() < until; gap = Math.min(gap * 1.5, 2000)) {
    await new Promise(r => setTimeout(r, gap))
    const r = await rpc('dataset.result', { job })
    if (r.error) throw new Error(r.error)
    if (!r.pending) return r.value
  }
  throw new Error('the query gave no answer in time')
}

/** A page's op through the plugin API; a resendable one whose connection dropped goes once more (the page may
 *  be gone already: nobody else would send its last edits again). */
async function postOp(ctx, aid, op, args) {
  const send = () => ctx.rest(`/artifacts/${enc(aid)}/op`, { method: 'POST', body: { op, args } })
  const rpc = LIVE_OPS.has(op) ? agentRpc() : null // before the send: the focus may move while it runs
  try {
    const value = await send()
    return rpc && value?.no_ctx ? await liveOverRpc(rpc, aid, op, args, value) : value
  } catch (err) {
    const msg = String(err?.message ?? err)
    if (/^\d{3}:/.test(msg) || !DROPPED.test(msg) || !resendable(op, args)) throw err
    return send()
  }
}

/** A frame's notify args checked: {message, kind, ms} or null (the kit's bridge sends a string of at most
 *  300 characters, info | success | error, and null or a duration of at most 15 s). */
function notifyArgs(a) {
  if (!a || typeof a !== 'object') return null
  const { message, kind, ms = null } = a
  if (typeof message !== 'string' || !message.trim() || message.length > 300) return null
  if (kind !== 'info' && kind !== 'success' && kind !== 'error') return null
  if (ms !== null && !(typeof ms === 'number' && Number.isFinite(ms) && ms > 0 && ms <= 15000)) return null
  return { message, kind, ms }
}

// A frame's notes are Hermes' own toasts: one frame may not flood the stack. Per frame, a note less than a
// second after the last one shown, the same words again within the minute, or a sixth in a minute is answered
// (the page does not retry) and not shown.
const NOTE_GAP_MS = 1000
const NOTE_WINDOW_MS = 60000
const NOTE_MAX = 5
/** Whether a frame's note shows now; `g` is that frame's own {times, msg}, updated when it does. */
function noteGate(g, message, now) {
  g.times = g.times.filter(at => now - at < NOTE_WINDOW_MS)
  const last = g.times.length ? g.times[g.times.length - 1] : null
  if (last !== null && (now - last < NOTE_GAP_MS || message === g.msg)) return false
  if (g.times.length >= NOTE_MAX) return false
  g.times.push(now)
  g.msg = message
  return true
}
/** A frame's note as shown: under its artifact's name (cut to 40), so it never reads as Hermes' own words. */
function noteText(title, message) {
  const name = String(title || '').trim()
  return `${name.length > 40 ? `${name.slice(0, 39)}…` : name || '?'}: ${message}`
}

// Reload of a hung page. Measured in Chromium 157 (harness): every sandboxed artifact frame of the window shares ONE
// renderer process, so a hung page freezes them all and a frame mounted again lands in the same hung process and
// stays blank (and keeps it alive). Once no frame is left in it, the browser ends the hung process by itself,
// about 10.5 s after it emptied; a frame that lands in it before then keeps it until that frame goes too. So a
// Reload takes down EVERY frame of the plugin (the viewers' frames and the gallery's cards: $frameHold), waits,
// mounts the page again, and counts it recovered when the new frame says hello; no hello in RESTART_HELLO_MS:
// down again, a shorter or longer pause, up to three tries, then the band says what does work.
const RESTART_PAUSES = [11000, 2000, 6000] // before each try (the first: past the ~10.5 s the browser takes)
const RESTART_HELLO_MS = 4000
const RELEASE_MS = 11000 // a stalled frame that goes another way (another artifact, the pane closed): frames wait too
const FRAME_SETS = new Set() // every viewer's frames: a hung process stops them all, a hung page only its own
const $frameHold = atom(0) // frames of this plugin may mount from this time on (ms since epoch; 0: now)
let holdTimer = null
/** Keep every artifact frame of the plugin unmounted for ms (a longer hold already running wins). */
function holdFrames(ms) {
  const until = Date.now() + ms
  if (until <= $frameHold.get()) return
  $frameHold.set(until)
  clearTimeout(holdTimer)
  holdTimer = setTimeout(() => { if (Date.now() >= $frameHold.get() - 10) $frameHold.set(0) }, ms)
}
const framesHeld = () => $frameHold.get() > Date.now()

let frameSeq = 0
let fromMaking = null // the artifact a being-made placeholder turned into: its outline stays until the page is ready

/** Whether a viewer's stage is where the person can see it: the app's tab in front, the stage rendered,
 *  not hidden by CSS (visibility, opacity, content-visibility; checkVisibility where the engine has it, else
 *  its size), inside the window, and not clipped away (io: the IntersectionObserver's last word, when it has
 *  one). The stage holds both frames, so the pending one's own opacity 0 does not count against it. */
function inSightOf(el, io = null) {
  try {
    if (document.hidden || !el || el.isConnected === false) return false
    if (typeof el.checkVisibility === 'function') {
      if (!el.checkVisibility({ checkOpacity: true, checkVisibilityCSS: true })) return false
    } else if (!(el.offsetWidth > 0 && el.offsetHeight > 0)) return false
    const r = el.getBoundingClientRect()
    const vw = window.innerWidth || document.documentElement?.clientWidth || 0
    const vh = window.innerHeight || document.documentElement?.clientHeight || 0
    if (!(r.width > 0 && r.height > 0) || r.right <= 0 || r.bottom <= 0 || (vw && r.left >= vw) || (vh && r.top >= vh)) return false
    return io?.seen ? io.visible : true
  } catch {
    return Boolean(el && el.offsetWidth > 0 && el.offsetHeight > 0 && !document.hidden)
  }
}

/** The frames one viewer holds: the one shown and at most one pending (a new version loading out of sight),
 *  in the order they were made (the DOM order: a frame is never moved, which would reload it). Plain state;
 *  time only through tick(), so it runs under test without React. hooks: change() after any change a render
 *  shows; report(aid, kind, body); reveal(rec) when a frame comes on screen; presenting(); now(). */
function makeFrames(hooks = {}) {
  const now = hooks.now || (() => Date.now())
  const later = hooks.later || ((fn, ms) => setTimeout(fn, ms))
  const recs = new Map()
  let shown = null, pending = null, band = null, lastTick = null
  const view = { current: null } // the shown frame's port: pins, comment mode, the title menu
  const changed = () => {
    view.current = shown?.port || null
    try { hooks.change?.() } catch {}
  }
  const report = (rec, kind, body) => { try { hooks.report?.(rec.aid, kind, { version: rec.v, ...body }) } catch {} }
  const outcome = (rec, o, extra = null) => {
    if (rec.outcome === o) return
    rec.outcome = o
    report(rec, 'shown', { outcome: o, ...extra })
  }
  function make(key, v, aid, src = null) {
    const rec = { id: ++frameSeq, key, v, aid, src, err: null, hello: 0, legacy: false, port: null, ready: null, outcome: null,
      queue: [], exports: null, pre: 0, waited: 0, beat: now(), stalled: false, stallSent: false, held: null, dead: false }
    recs.set(rec.id, rec)
    return rec
  }
  function drop(rec) {
    if (!rec || rec.dead) return
    // A hung frame leaving (stalled, or on screen and silent for two beats and more): no frame may land in its process until the
    // browser has ended it.
    const quiet = shown === rec && rec.port && !rec.legacy && rec.hello >= PROTOCOL && now() - rec.beat > 2 * BEAT_MS + 500
    if (rec.stalled || quiet) try { hooks.hold?.(RELEASE_MS) } catch {}
    rec.dead = true
    rec.editing = false
    if (mp4Job?.rec === rec) {
      toast(noteText(mp4Job.title, tr('mp4Gone')), 'error')
      stopMp4(mp4Job, tr('mp4Gone'))
    }
    recs.delete(rec.id) // out of the list: React unmounts the frame now
    rec.queue.length = 0 // its waiting ops go with it
    if (shown === rec) shown = null
    if (pending === rec) pending = null
    const close = () => {
      rec.grace = false
      try { rec.port?.close() } catch {}
      rec.port = null
    }
    if (rec.wasShown && rec.port) { // its page's last words while it unloads: CLOSE_GRACE_MS, then closed
      rec.grace = true
      later(() => { close(); try { hooks.gone?.(rec) } catch {} }, CLOSE_GRACE_MS)
    } else close()
  }
  function reveal(rec, b = null) {
    if (rec.dead) return
    if (shown && shown !== rec) drop(shown)
    if (pending === rec) pending = null
    shown = rec
    rec.wasShown = true
    if (b) band = b
    rec.held = null
    rec.beat = now()
    const q = rec.queue.splice(0)
    changed()
    try { hooks.reveal?.(rec) } catch {}
    q.forEach(fn => { try { fn() } catch {} })
  }
  /** A frame that did not load (drew nothing, or no ready in time): with one on screen it goes and a band
   *  offers it; alone it shows anyway, with the band. */
  function fail(rec, why) {
    if (shown && shown !== rec) {
      band = { kind: 'failed', why, v: rec.v, old: shown.v, key: rec.key, aid: rec.aid, src: rec.src }
      drop(rec)
      changed()
    } else reveal(rec, { kind: 'failed', why, v: rec.v, old: null, key: rec.key })
  }
  const threwBand = rec => ({ kind: 'failed', why: 'threw', v: rec.v, old: null, key: rec.key })
  const live = rec => Boolean(rec && !rec.dead && recs.get(rec.id) === rec)
  let restart = null // a Reload of a hung page: {key, v, aid, src, try, until, rec, deadline}
  function nextTry(t) {
    restart.rec = null
    restart.try++
    if (restart.try > RESTART_PAUSES.length) {
      band = { kind: 'stuck', key: restart.key, v: restart.v, aid: restart.aid, src: restart.src }
      restart = null
    } else {
      const pause = RESTART_PAUSES[restart.try - 1]
      restart.until = t + pause
      try { hooks.hold?.(pause) } catch {}
    }
    changed()
  }
  /** Frames whose page has not beaten for STALL_BAND_MS at time t (with a heartbeat at all). */
  const silent = t => [...recs.values()].filter(r => r.port && !r.legacy && r.hello >= PROTOCOL && t - r.beat > STALL_BAND_MS).length
  const api = {
    silent,
    get restarting() { return Boolean(restart) },
    view,
    get shown() { return shown },
    get pending() { return pending },
    get band() { return band },
    list: () => [...recs.values()],
    live,
    hidden: rec => shown !== rec,
    /** The frame to show is `key` (artifact, version, reload, page). mode 'swap': load it out of sight first;
     *  'now': replace at once (another artifact, a live type, Reload). The new record, or null when that one
     *  is already shown or loading. */
    want(key, v, aid, mode = 'swap') {
      if (shown && shown.key === key) {
        if (pending) drop(pending)
        if (band?.kind === 'failed' && band.key !== key) band = null
        changed()
        return null
      }
      if (pending && pending.key === key) return null
      if (pending) drop(pending) // the newest wins
      band = null
      restart = null // another version or artifact: that one loads (after a hold still running)
      const rec = make(key, v, aid)
      if (mode === 'now' || (shown && shown.aid !== aid)) reveal(rec)
      else {
        pending = rec
        changed()
      }
      return rec
    },
    /** The page on screen saved a newer version of itself and stays (keepFrame): its reports name that one. */
    /** The page on screen saved a newer version of itself and stays (keepFrame): its FUTURE reports go under
     *  that version. No "shown" for it: that version never had a load of its own, so the agent keeps hearing
     *  "not opened yet" for it, and what this frame logged before the save stays under the version it loaded. */
    advance(key, v) {
      const s = shown
      if (!s || s.key !== key || s.v === v || typeof v !== 'number') return
      s.v = v
    },
    /** A frame that was shown and has just gone, whose port still serves (CLOSE_GRACE_MS). */
    closing: rec => Boolean(rec && rec.dead && rec.grace),
    setSrc(rec, src) {
      if (!live(rec)) return
      rec.src = src
      changed()
    },
    setErr(rec, err) {
      if (!live(rec)) return
      rec.err = String(err)
      if (pending === rec) return fail(rec, 'load')
      changed()
    },
    /** The person is in the middle of an edit in rec's page (its "editing" event), or it is over: Viewer keeps the
     *  frame meanwhile, whatever version came. */
    editing(rec, on) {
      if (!live(rec) || Boolean(rec.editing) === on) return
      rec.editing = on
      changed()
    },
    hold(rec, fn) { if (live(rec)) rec.queue.push(fn) },
    hello(rec, pv) {
      if (!live(rec)) return
      rec.hello = Number(pv) || 0
      // An older bridge (an older server behind this Desktop) sends no ready: shown at once, as before.
      rec.legacy = rec.hello < PROTOCOL
      if (rec.legacy && pending === rec) reveal(rec)
      if (restart?.rec === rec) { // the page is back: a fresh load, which reports as one
        restart = null
        if (band?.kind === 'restarting') band = null
        changed()
      }
    },
    port(rec, port) {
      if (!live(rec)) return
      rec.port = port
      rec.beat = now()
      if (shown === rec) changed()
    },
    /** The page's ready: shown unless it threw AND drew nothing (blank); a missing blank counts as false. */
    ready(rec, threw, blank = false) {
      if (!live(rec) || rec.ready) return
      threw = Boolean(threw)
      blank = threw && blank === true
      rec.ready = { threw, blank }
      outcome(rec, threw ? 'threw' : 'ready', blank ? { blank: true } : null) // blank: the old one stayed
      if (pending === rec) {
        if (blank) return fail(rec, 'blank')
        const b = threw ? threwBand(rec) : null
        if (hooks.presenting?.()) { rec.held = { band: b }; return } // not under a deck being presented: when it ends
        return reveal(rec, b)
      }
      if (shown === rec) {
        if (threw) band = { ...threwBand(rec), why: blank ? 'blank' : 'threw' }
        else if (band?.kind === 'failed' && band.key === rec.key) band = null // a slow one that made it after all
        changed()
      }
    },
    diag(rec, detail) {
      if (!live(rec) && !(rec?.dead && rec.grace)) return
      const body = diagBody(detail)
      if (body) report(rec, 'diag', body)
    },
    beat(rec) {
      if (!live(rec)) return
      rec.beat = now()
      if (!rec.stalled) return
      rec.stalled = false
      // It was only busy: the server's record goes back to how the page had shown.
      if (rec.stallSent) {
        rec.stallSent = false
        if (rec.outcome === 'ready' || rec.outcome === 'threw') {
          report(rec, 'shown', { outcome: rec.outcome, recovered: true, ...(rec.ready?.blank ? { blank: true } : {}) })
        }
      }
      if (band?.kind === 'stalled' && shown === rec) band = null
      changed()
    },
    /** Every TICK_MS: the wait for ready and the heartbeat. inSight: the host's tab is in front and this
     *  viewer's pane is shown. A tick that comes late (a host asleep or throttled) accuses no page. */
    tick(inSight) {
      const t = now()
      const late = lastTick !== null && t - lastTick > 2 * TICK_MS
      const step = lastTick === null || late ? TICK_MS : t - lastTick
      lastTick = t
      const held = Boolean(hooks.held?.())
      if (held) inSight = false // the frames are down: nothing loads, nothing beats
      if (restart && !restart.rec && t >= restart.until && !held) {
        const r = make(restart.key, restart.v, restart.aid, restart.src)
        restart.rec = r
        restart.deadline = t + RESTART_HELLO_MS
        reveal(r)
      } else if (restart?.rec && !restart.rec.hello && t >= restart.deadline) {
        drop(restart.rec) // landed in the hung process again
        nextTry(t)
      }
      if (inSight) {
        for (const rec of [...recs.values()]) {
          if (rec.ready || rec.legacy || rec.outcome || !rec.src || rec.err) continue
          // The wait starts at the page's hello (or, without one, WAIT_START_MS after the frame loads).
          if (!rec.hello && rec.pre < WAIT_START_MS) { rec.pre += step; continue }
          rec.waited += step
          if (rec.waited < SWAP_WAIT_MS) continue
          outcome(rec, 'timeout')
          if (pending === rec) fail(rec, 'timeout')
          else if (shown === rec) {
            band = { kind: 'failed', why: 'timeout', v: rec.v, old: null, key: rec.key }
            changed()
          }
        }
      }
      const s = shown
      if (!s || !s.port || s.legacy || s.hello < PROTOCOL) return
      if (late || !inSight) { s.beat = t; return } // paused: no beats are expected of a page nobody sees
      const gap = t - s.beat
      if (!s.stalled && gap > STALL_BAND_MS) {
        s.stalled = true
        band = { kind: 'stalled', key: s.key }
        changed()
      }
      // Only a page that is silent alone is the culprit: when other frames (another version loading, another
      // viewer) went silent with it, the whole process is stuck and no page is blamed to the server.
      if (s.stalled && !s.stallSent && gap >= STALL_REPORT_MS) {
        let others = -1
        FRAME_SETS.forEach(f => { others += f.silent(t) })
        if (others > 0) return
        s.stallSent = true
        report(s, 'shown', { outcome: 'stalled' })
      }
    },
    presenting(on) { if (!on && pending?.held) reveal(pending, pending.held.band) },
    /** "Show vN" on a failed band: that version, at once. */
    force() {
      const b = band
      if (!b || b.kind !== 'failed' || !b.src) return
      band = null
      if (pending) drop(pending)
      reveal(make(b.key, b.v, b.aid, b.src))
    },
    /** Reload on a stalled band (or Try again once it is stuck): every frame down, then the page again. */
    reload() {
      const base = shown || (band?.kind === 'stuck' ? band : null)
      if (!base || restart) return
      const info = { key: base.key, v: base.v, aid: base.aid, src: base.src }
      const hung = Boolean(shown?.stalled)
      if (pending) drop(pending)
      if (shown) drop(shown) // a hung one holds every frame as it goes (RELEASE_MS)
      restart = { ...info, try: 1, until: now() + RESTART_PAUSES[0], rec: null, deadline: 0 }
      if (!hung) try { hooks.hold?.(RESTART_PAUSES[0]) } catch {}
      band = { kind: 'restarting', key: info.key }
      changed()
    },
    dispose() {
      FRAME_SETS.delete(api)
      for (const rec of [...recs.values()]) drop(rec)
      band = null
      restart = null
    }
  }
  FRAME_SETS.add(api)
  return api
}

/** A page's "diag" detail made safe to forward: the server checks it too, this keeps one post small. */
function diagBody(detail) {
  const d = detail && typeof detail === 'object' ? detail : {}
  const cut = (x, n) => (typeof x === 'string' ? x.slice(0, n) : undefined)
  const count = x => (Number.isFinite(x) && x > 0 ? Math.min(Math.floor(x), 1e6) : 0)
  const all = Array.isArray(d.entries) ? d.entries.filter(e => e && typeof e === 'object') : []
  const entries = all.slice(0, 20).map(e => {
    const o = { k: cut(e.k, 20) || 'other', m: cut(e.m, 300) || '', n: count(e.n) || 1 }
    for (const [k, n] of [['at', 200], ['tag', 20], ['url', 500]]) if (typeof e[k] === 'string') o[k] = e[k].slice(0, n)
    if (Array.isArray(e.stack)) o.stack = e.stack.slice(0, 3).filter(s => typeof s === 'string').map(s => s.slice(0, 200))
    return o
  })
  const dropped = count(d.dropped) + (all.length - entries.length)
  return entries.length || dropped ? { entries, dropped } : null
}

// Page diagnostics and frame outcomes to the plugin's own routes (artifacts/<id>/diag, /shown) with the version
// THIS host holds for the frame, never the page's claim. Best effort and never in the page's way: a failed post
// is dropped; the server's {off: true} (the page_diagnostics setting is off) stops them for this run of the app.
let reportsOff = false
const reportQ = new Map() // artifact id -> {busy, items: [{kind, body}]}
function hostReport(ctx, aid, kind, body) {
  if (reportsOff || !aid || !ctx?.rest) return
  let q = reportQ.get(aid)
  if (!q) reportQ.set(aid, (q = { busy: false, items: [] }))
  const last = q.items[q.items.length - 1]
  if (kind === 'diag' && last?.kind === 'diag' && last.body.version === body.version) {
    // Waiting for the gap: one post for both (the counts are deltas; the server merges equal entries).
    const all = last.body.entries.concat(body.entries)
    last.body.entries = all.slice(0, 20)
    last.body.dropped += body.dropped + (all.length - last.body.entries.length)
  } else {
    if (q.items.length >= 20) q.items.shift() // a page that floods: the oldest go
    q.items.push({ kind, body: { ...body, viewer: 'desktop' } })
  }
  pumpReports(ctx, aid, q)
}
async function pumpReports(ctx, aid, q) {
  if (q.busy) return
  q.busy = true
  try {
    while (q.items.length && !reportsOff) {
      const { kind, body } = q.items.shift()
      try {
        const r = await ctx.rest(`/artifacts/${enc(aid)}/${kind}`, { method: 'POST', body })
        if (r && r.off === true) reportsOff = true
      } catch {}
      if (q.items.length) await new Promise(res => setTimeout(res, REPORT_GAP_MS))
    }
  } finally {
    q.busy = false
    if (!q.items.length && reportQ.get(aid) === q) reportQ.delete(aid)
  }
}

/** Where an edit made while a newer version came went: said once, when it is over (or its page is gone). */
function sayLanded(ctx, rec) {
  const landed = rec.landed
  if (!landed || rec.saving) return
  rec.landed = null
  if (landed.kept) toast(noteText(landed.title, tr('editKept', landed.kept)), 'info', 15000, { label: tr('editKeptOpen'), onClick: () => openVersion(ctx, rec.aid, landed.kept) })
  else toast(noteText(landed.title, tr('editMerged')))
}

// MP4 for a film's page: its data: frame is no secure context, so it has no VideoEncoder; this window has one. The page (agent
// code) draws, and puts the file together; here its pictures and sound only become encoded chunks. One export at a time, started
// by a press in the frame on screen, over as soon as that frame goes, a step is refused or MP4_IDLE_MS pass without one. A new
// start takes the place of its own page's (the person's export over one the film's code began) and of one with no picture yet.
const MP4_MAX = { side: 4096, pixels: 3840 * 2160, fps: 60, bitrate: 16e6, seconds: 1800, samples: 4800 }
const MP4_IDLE_MS = 60000
let mp4Job = null, mp4Jobs = 0
/** The same function as encode.js's (types/motion), which says what it does. */
async function mp4Encoder({ width, height, fps, bitrate, codecs }) {
  const video = { width, height, bitrate, framerate: fps, avc: { format: 'avc' } }
  const audio = { codec: 'mp4a.40.2', sampleRate: 48000, numberOfChannels: 2, bitrate: 160000 }
  const takes = (Encoder, config) => Encoder.isConfigSupported(config).then(answer => answer.supported, () => false)
  for (const codec of codecs) if (!video.codec && await takes(VideoEncoder, { ...video, codec })) video.codec = codec
  if (!video.codec) return null
  const hasSound = typeof AudioEncoder === 'function' && await takes(AudioEncoder, audio)
  let made = { video: [], sound: [] }, failed = null, muted = !hasSound, pictures = 0, samples = 0
  const copy = data => new Uint8Array(ArrayBuffer.isView(data) ? data.buffer.slice(data.byteOffset, data.byteOffset + data.byteLength) : data.slice(0))
  const output = (kind, config) => (chunk, meta) => {
    const data = new Uint8Array(chunk.byteLength)
    chunk.copyTo(data)
    made[kind].push({ data, key: chunk.type === 'key', pts: chunk.timestamp })
    if (meta?.decoderConfig?.description) made[config] = copy(meta.decoderConfig.description)
  }
  const seen = new VideoEncoder({ output: output('video', 'avcC'), error: err => { failed = failed || err } })
  const heard = hasSound ? new AudioEncoder({ output: output('sound', 'asc'), error: () => { muted = true } }) : null
  seen.configure(video)
  heard?.configure(audio)
  const take = () => {
    if (failed) throw failed
    const out = { ...made, muted }
    made = { video: [], sound: [] }
    return out
  }
  const room = async encoder => { while (encoder.encodeQueueSize > 4 && !failed) await new Promise(done => setTimeout(done, 2)) }
  const close = why => {
    failed = failed || why || new Error('closed')
    for (const encoder of [seen, heard]) if (encoder && encoder.state !== 'closed') encoder.close()
  }
  return {
    hasSound,
    async picture(planes) {
      if (failed) throw failed
      const frame = new VideoFrame(planes, { format: 'I420', codedWidth: width, codedHeight: height, colorSpace: { primaries: 'bt709', transfer: 'bt709', matrix: 'bt709', fullRange: false },
        timestamp: Math.round(pictures * 1e6 / fps), duration: Math.round(1e6 / fps) })
      try { seen.encode(frame, { keyFrame: pictures++ % (fps * 2) === 0 }) } finally { frame.close() }
      await room(seen)
      return take()
    },
    async sound(planes) {
      if (muted) return take()
      const tones = new AudioData({ format: 'f32-planar', sampleRate: 48000, numberOfFrames: planes.length / 2, numberOfChannels: 2, timestamp: Math.round(samples * 1e6 / 48000), data: planes })
      try { heard.encode(tones) } finally { tones.close() }
      samples += planes.length / 2
      await room(heard)
      return take()
    },
    async finish() {
      await seen.flush().catch(err => { throw failed || err })
      if (!muted) await heard.flush().catch(() => { muted = true })
      const rest = take()
      close()
      return rest
    },
    close
  }
}
function stopMp4(job, why) {
  if (mp4Job !== job) return
  mp4Job = null
  clearTimeout(job.idle)
  job.rec.mp4Over = why
  job.encoder?.close(new Error(why))
}
async function startMp4(rec, title, a) {
  if (mp4Job && mp4Job.rec !== rec && mp4Job.pictures) throw new Error(tr('mp4Busy'))
  const { width, height, fps, bitrate, codecs } = a || {}
  const whole = (n, most) => Number.isInteger(n) && n > 0 && n <= most
  if (![width, height].every(n => whole(n, MP4_MAX.side) && n % 2 === 0) || width * height > MP4_MAX.pixels || !whole(fps, MP4_MAX.fps) || !whole(bitrate, MP4_MAX.bitrate) ||
      !Array.isArray(codecs) || codecs.length > 10 || !codecs.every(c => typeof c === 'string' && /^avc1\.[0-9a-f]{6}$/.test(c))) throw new Error('mp4.start: settings out of range')
  if (mp4Job) stopMp4(mp4Job, 'another export took its place')
  const job = mp4Job = { id: ++mp4Jobs, rec, title, width, height, fps, pictures: 0, samples: 0, encoder: null, busy: true, idle: 0 }
  try {
    const encoder = typeof VideoEncoder === 'function' ? await mp4Encoder({ width, height, fps, bitrate, codecs }) : null
    if (mp4Job !== job) {
      encoder?.close()
      throw new Error(rec.mp4Over)
    }
    if (!encoder) return stopMp4(job, 'no encoder'), { ok: false }
    job.encoder = encoder
    job.busy = false
    job.idle = setTimeout(() => stopMp4(job, tr('mp4Idle')), MP4_IDLE_MS)
    return { ok: true, job: job.id, sound: encoder.hasSound }
  } catch (err) {
    stopMp4(job, String(err?.message || err))
    throw err
  }
}
/** One mp4.* op of rec's page: {ok, job, sound}, or the chunks encoded meanwhile. Every step after start names its job. */
async function mp4Step(rec, title, step, a, gesture) {
  if (step === 'start') {
    if (!gesture) throw new Error('an MP4 export needs a click in the page')
    return await startMp4(rec, title, a)
  }
  const job = mp4Job?.rec === rec && mp4Job.id === a?.job ? mp4Job : null
  if (step === 'cancel') return job && stopMp4(job, 'cancelled'), { ok: true }
  if (!job) throw new Error(rec.mp4Over || 'no MP4 export is running')
  clearTimeout(job.idle)
  job.idle = setTimeout(() => stopMp4(job, tr('mp4Idle')), MP4_IDLE_MS)
  try {
    if (job.busy) throw new Error('mp4: one step at a time')
    job.busy = true
    const planes = a.planes
    if (step === 'picture') {
      if (!(planes instanceof Uint8Array) || planes.length !== job.width * job.height * 1.5 || ++job.pictures > MP4_MAX.seconds * job.fps) throw new Error('mp4.picture: not the I420 bytes of the size asked for, or too many')
      return await job.encoder.picture(planes)
    }
    if (step === 'sound') {
      const n = planes instanceof Float32Array ? planes.length / 2 : 0
      job.samples += n
      if (!Number.isInteger(n) || n < 1 || n > MP4_MAX.samples || job.samples > (job.pictures / job.fps + 1) * 48000) throw new Error('mp4.sound: not two channels of samples, or more than the pictures last')
      return await job.encoder.sound(planes)
    }
    if (step !== 'finish') throw new Error('mp4: no such step')
    const rest = await job.encoder.finish()
    stopMp4(job, 'finished')
    return rest
  } catch (err) {
    stopMp4(job, String(err?.message || err))
    throw err
  } finally {
    job.busy = false
  }
}

/** One frame's bridge (hello -> its own MessagePort; ops -> plugin API; events both ways). A frame out of sight
 *  answers reads at once and keeps the rest until it is shown (PASS_OPS). */
function useBridge(ref, art, ctx, portRef, rec, F) {
  const t = usePluginI18n(ID)
  useEffect(() => {
    watchTheme()
    themePorts.add(portRef)
    const offSingleKeys = $singleKeys.listen(on => postToPage(portRef, 'single-keys', { on }))
    return () => { themePorts.delete(portRef); offSingleKeys() }
  }, [])
  useEffect(() => {
    if (!art) return undefined
    const art0 = art
    const { id: aid, title } = art
    // The artifact as the list has it now (its chat and latest version move on while the frame stays).
    const live = () => { const c = current(); return c && c.id === aid ? c : art0 }
    const pageEvent = (event, detail) => {
      if (event === 'ready') return F.ready(rec, detail?.threw === true, detail?.blank === true)
      if (event === 'diag') return F.diag(rec, detail)
      if (event === 'alive') return F.beat(rec)
      if (event === 'unsent') return holdUnsent(ctx, rec, detail)
      if (event === 'hot') return hotAnswer(rec.port, detail)
      if (event === 'editing') {
        rec.wantsEditing = detail?.on === true
        if (rec.wantsEditing) return F.editing(rec, true)
        // Over and saved: the list first, so the newest loads once. Typed on meanwhile: it goes on waiting.
        return refresh(ctx).then(() => {
          if (rec.wantsEditing) return
          F.editing(rec, false)
          sayLanded(ctx, rec)
        })
      }
      if (F.hidden(rec)) return // out of sight and inert: nothing the person did there
      if (event === 'pick-ready') {
        // A frame about to give way to one loading behind it (the same artifact opened again, a new version) keeps
        // the click held: it goes to the page shown next (V6f: it went to the frame leaving), which says so too.
        if (!$picking.get() || F.pending) return
        // The cover goes only once the frame takes presses itself: drawn as shown and not inert. The page can say so
        // before the render that reveals it lands (V6g: a press 15 ms after it hit the still inert frame, lost).
        const go = () => {
          if (!$picking.get() || F.hidden(rec) || !F.live(rec)) return
          $pickOn.set(true)
          // to this frame's own port: it may say so before it is revealed (the shown port then is none: V6f, a design's)
          if ($pickHeld.get()) giveHeld(rec.port, () => ref.current?.getBoundingClientRect())
        }
        const takes = n => {
          const w = ref.current?.closest('[data-frame]')
          if (!w || (w.getAttribute('data-frame') === 'shown' && !w.inert) || n >= FRAME_TAKES_TRIES) return go()
          requestAnimationFrame(() => takes(n + 1))
        }
        takes(0)
        return
      }
      onPageEvent(event, detail)
    }
    const goToPart = () => {
      const wanted = $goto.get()
      if (!wanted || wanted.id !== aid || !portRef.current) return
      $goto.set(null)
      postToPage(portRef, 'goto', { part: wanted.part })
    }
    const onMessage = e => {
      const frame = ref.current
      if (!frame || e.source !== frame.contentWindow || !F.live(rec)) return
      const d = e.data
      if (!d || d.__hermes_bridge !== 1 || d.kind !== 'hello') return
      F.hello(rec, typeof d.v === 'number' ? d.v : 0)
      const ch = new MessageChannel()
      portRef.current = ch.port1
      const handle = async m => {
        const reply = r => ch.port1.postMessage({ id: m.id, ...r })
        const gesture = navigator.userActivation?.isActive === true
        const art = live()
        try {
          // An export of a type of ours may take longer than a click counts: for those any press so far is enough.
          const pressed = gesture || (m.op === 'download' && (art.type || 'page') !== 'page' && navigator.userActivation?.hasBeenActive)
          if (!pressed && (m.op === 'navigate' || m.op === 'download' || m.op === 'connectors' || (m.op === 'present' && m.args?.on))) {
            return reply({ ok: false, error: `${m.op} needs a click or a key in the page` })
          }
          if (m.op === 'navigate') {
            $page.set(String(m.args?.page || '') || null)
            return reply({ ok: true, value: { ok: true } })
          }
          if (m.op === 'download') {
            const a = m.args || {}
            // Binary exports (xlsx, docx, pdf, png, ...) arrive as a Blob: it must go through as it is,
            // JSON.stringify of one is "{}".
            const c = a.content
            const raw = c instanceof Blob || c instanceof ArrayBuffer || ArrayBuffer.isView(c) || typeof c === 'string'
            // The toast says how it went; a failure is not the page's to retry (its own fallback would save
            // it after the person was told it failed).
            return reply({ ok: true, value: { ok: saveFile(a.name, raw ? c : JSON.stringify(c), a.type) } })
          }
          if (m.op === 'chrome') {
            // Each part only when the page names it: a later call for its Edit commands keeps its exports.
            const a = m.args || {}
            if (Array.isArray(a.exports) || !('edit' in a || 'shortcuts' in a || 'view' in a || 'comments' in a)) rec.exports = pageExportList(a.exports)
            if ('view' in a) rec.viewCommands = pageViewList(a.view)
            if ('comments' in a) rec.comments = a.comments === true
            if ('edit' in a) rec.edit = pageEditList(a.edit)
            if ('shortcuts' in a) rec.shortcuts = pageShortcutList(a.shortcuts)
            if (!F.hidden(rec)) showChrome(rec) // else when it is shown
            return reply({ ok: true, value: { ok: true } })
          }
          if (m.op === 'view') {
            const session = host.state.focusedStoredSessionId?.get?.() || art.session
            if (!session) return reply({ ok: true, value: { ok: false } })
            const value = await ctx.rest(`/artifacts/${enc(aid)}/op`, {
              method: 'POST',
              body: { op: 'view', args: { session, context: m.args?.context || {} } }
            })
            viewSessions.set(aid, session)
            return reply({ ok: true, value })
          }
          if (m.op === 'connectors') {
            const server = String(m.args?.server || '').slice(0, 100)
            host.navigate(`/capabilities?tab=connectors${server ? `&server=${enc(server)}` : ''}`)
            return reply({ ok: true, value: { ok: true } })
          }
          if (m.op === 'allowlist') {
            // The page only asks to see it: the servers and the command come from the server for this
            // artifact and show in the host's own dialog, so page code can't put another command there.
            if (!gesture) return reply({ ok: false, error: 'showing how to allow a server needs a click in the page' })
            await showAllowHelp(ctx, aid)
            return reply({ ok: true, value: { ok: true } })
          }
          if (m.op === 'present') {
            const on = Boolean(m.args?.on)
            $presenting.set(on)
            try {
              if (on && !document.fullscreenElement) await document.documentElement.requestFullscreen()
              if (!on && document.fullscreenElement) await document.exitFullscreen()
            } catch {} // without a gesture the frame still fills the window
            return reply({ ok: true, value: { ok: true, fullscreen: Boolean(document.fullscreenElement) } })
          }
          if (m.op === 'notify') {
            // The kit's short note (kit.js toast): Hermes' own toast, under the artifact's name and kept to a
            // few (noteGate). A plain page has no kit: it shows its own, so its call is answered quietly with
            // shown:false (a refusal would throw in the page on every call). A new version's note, said while it loads
            // out of sight, comes up with it.
            if ((art.type || 'page') === 'page') return reply({ ok: true, value: { ok: false, shown: false } })
            const note = notifyArgs(m.args)
            if (!note) return reply({ ok: false, error: 'notify takes {message: 1-300 characters, kind: info|success|error, ms: null or 1-15000}' })
            const say = () => { if (noteGate(rec.notes || (rec.notes = { times: [], msg: '' }), note.message, Date.now())) toast(noteText(art.title, note.message), note.kind, note.ms) }
            if (F.hidden(rec)) F.hold(rec, say)
            else say()
            return reply({ ok: true, value: { ok: true } })
          }
          if (m.op === 'ask.open') { // a type's own Ask Hermes (hermes.askHere): the host's composer, the person sends
            if (!gesture) return reply({ ok: false, error: 'askHere needs a click or a key in the page' })
            const goesAlong = JSON.stringify(m.args?.data ?? null)
            if (goesAlong.length > WISH_ALONG_MAX) return reply({ ok: false, error: `what goes along is at most ${WISH_ALONG_MAX} characters as JSON` })
            openAsk(aid, m.args || {})
            return reply({ ok: true, value: { mode: 'opened' } })
          }
          if (m.op === 'link') { // Copy link to a part of the artifact: the link is ours, the page only names the part
            const part = String(m.args?.part ?? '')
            if (!/^[\w-]{1,64}$/.test(part)) return reply({ ok: false, error: 'link takes {part: an id of 1-64 letters, digits, - and _}' })
            await copyText(artifactLink(aid, part))
            return reply({ ok: true, value: { ok: true } })
          }
          if (m.op === 'vendor') {
            return reply({ ok: true, value: await fetchVendor(ctx, String(m.args?.name || '')) })
          }
          if (m.op === 'ifc.reader') { // the IFC reader, downloaded from npm only on the person's click (ifc_reader.py)
            if (m.args?.fetch && !gesture) return reply({ ok: false, error: 'downloading the IFC reader needs a click in the page' })
            return reply({ ok: true, value: await ctx.rest(`/artifacts/${enc(aid)}/op`, { method: 'POST', body: { op: m.op, args: m.args || {} }, timeoutMs: 120000 }) })
          }
          if (m.op === 'sample') return reply(await pageSample(ctx, art, m.args, gesture))
          if (art.type === 'motion' && typeof m.op === 'string' && m.op.startsWith('mp4.')) return reply({ ok: true, value: await mp4Step(rec, art.title, m.op.slice(4), m.args, gesture) })
          if (m.op === 'showVersion') {
            // The page's History shows a version in place (null = back to the latest), reopening History there.
            await refresh(ctx) // a restore or a save may have made a newer version than the list knows
            const art = current() || art0
            const n = m.args?.version == null ? null : Number(m.args.version)
            if (n !== null && !(art.versions || []).includes(n)) return reply({ ok: false, error: 'no such version' })
            $reopen.set(m.args?.panel ? { panel: String(m.args.panel).slice(0, 20), version: n } : null)
            const next = n === art.version ? null : n
            if (next === $shown.get()) {
              keepFrame.delete(aid)
              $nonce.set($nonce.get() + 1)
            } else $shown.set(next)
            return reply({ ok: true, value: { ok: true } })
          }
          if (restores(m.op, m.args) && !gesture) return reply({ ok: false, error: 'restoring needs a click in the page' })
          // A deleted sheet back: the page's undo, sent once the edits before it are, so any click or key so far is enough.
          if (editHolds(m.op, m.args, 'restore_sheet') && !gesture && !navigator.userActivation?.hasBeenActive) return reply({ ok: false, error: 'restoring needs a click in the page' })
          if (m.op === 'doc.decide' && !gesture) return reply({ ok: false, error: 'accepting or rejecting needs a click in the page' })
          // A save follows what the person did in the page; a native picker (a colour, a file) ends outside
          // the page's own events, so any interaction with the app so far is enough here.
          if (m.op === 'save' && !gesture && !navigator.userActivation?.hasBeenActive) return reply({ ok: false, error: 'saving needs a click or key press in the page' })
          if (m.op === 'files.add' && !gesture && !navigator.userActivation?.hasBeenActive) return reply({ ok: false, error: 'adding a file needs a click, a key press or a drop in the page' })
          if (m.op === 'files.remove' && !gesture) return reply({ ok: false, error: 'removing a file needs a click in the page' })
          if (m.op === 'ds.default' && m.args && 'on' in m.args && !gesture) return reply({ ok: false, error: 'choosing the default design system needs a click in the page' })
          if (m.op === 'dataset.test' && !gesture) return reply({ ok: false, error: 'testing a query needs a click in the page' })
          if (m.op === 'dataset.edit' && !gesture) return reply({ ok: false, error: 'saving a query needs a click in the page' })
          if (m.op === 'dataset.approve') {
            // The page only asks: the yes is given in the host's own dialog, which a click in the frame can't reach.
            if (!gesture) return reply({ ok: false, error: 'allowing live data needs a click in the page' })
            const ids = (Array.isArray(m.args?.ids) ? m.args.ids : [m.args?.id]).map(x => String(x ?? '')).filter(Boolean).slice(0, 20)
            const allowed = await approveQueries(ctx, aid, ids.map(id => ({ id })), m.args?.version ?? null)
            return reply({ ok: true, value: { ok: true, allowed } })
          }
          // Words for Hermes: all of them shown, and nothing stored or sent before the person's yes.
          const wish = pageWish(art, m.op, m.args)
          if (m.op === 'send' && m.args?.deliver !== 'send') return reply({ ok: true, value: { ok: true, id: null, mode: await stageInChat(ctx, art, t('sendMsg', title, aid, stagedText(wish), true)).catch(() => 'none') } })
          if (wish && !(await askUser('send', wish))) return reply(m.op === 'ask' ? { ok: false, error: 'the user did not send it' } : { ok: true, value: { ok: true, id: null, mode: 'declined' } })
          const op = () => postOp(ctx, aid, m.op, wish ? wish.args : m.args || {})
          // One save at a time: a page's last one, sent as it goes, never lands before the one still on its way.
          const saved = m.op === 'save' ? (rec.saving = (rec.saving || Promise.resolve()).then(op, op)) : null
          let value = await (saved || op()).finally(() => { if (rec.saving === saved) rec.saving = null })
          // Sources' Test of args not allowed yet: the same host dialog, then the test runs.
          if (m.op === 'dataset.test' && value?.status === 'approval' &&
              await approveQueries(ctx, aid, [{ id: String(m.args?.id ?? ''), args: m.args?.args ?? {} }], null)) value = await op()
          if (m.op === 'sheet.edit' && cellsMoved(value)) reloadPins(ctx, aid)
          if (editedBy(m.op, m.args, value)) sawEdit(aid) // its "Updated" and the gallery's card follow the person's edit
          if (m.op === 'history.restore' && value.ok) await refresh(ctx)
          if (m.op === 'ds.default' && value.ok) $dsDefault.set(value.default || null) // the system's own page set it
          if (m.op === 'preview.set' && value.ok) {
            previewCache.delete(`${aid}:${value.version}`)
            refresh(ctx) // the card shows the new picture
          }
          if ((m.op === 'save' || m.op === 'dataset.edit') && value.ok) {
            // The page already shows what it saved: don't reload it (autosave can write several in a row). Not so once
            // a save went on top of a newer version, or when it came from a page already gone.
            if (value.merged) rec.behind = true
            if (!rec.behind && !F.closing(rec)) {
              if (!keepFrame.has(aid)) keepFrame.set(aid, new Set())
              keepFrame.get(aid).add(value.version)
            }
            refresh(ctx)
          }
          if (m.op === 'save' && (value.kept || value.merged)) {
            rec.landed = { title: art.title, kept: value.kept }
            if (value.kept) refresh(ctx) // changed meanwhile: the newest loads, the person's edit waits in Versions
          }
          if (m.op === 'save' && !rec.editing) sayLanded(ctx, rec)
          if (m.op === 'send') {
            value.mode = await toChat(t('sendMsg', title, aid, wish.text, true), true, art, askedAbout(wish.args))
            return reply({ ok: true, value })
          }
          if (m.op === 'doc.ask') {
            const a = wish.args
            if (a.kind !== 'convert') askedEdit(art) // a convert makes a new artifact from the doc
            value.mode = await toChat(t(a.kind === 'edit' ? 'docEditMsg' : a.kind === 'convert' ? 'docConvertMsg' : 'docAskMsg', title, aid, a, value.id), true, art, askedAbout(a))
            return reply({ ok: true, value })
          }
          if (m.op === 'sheet.ask' || m.op === 'board.ask') {
            askedEdit(art)
            value.mode = await toChat(t(LIVE_ASK_MSG[art.type], title, aid, wish.args, value.id), true, art, askedAbout(wish.args))
            return reply({ ok: true, value })
          }
          if (m.op === 'ask') {
            const mode = await toChat(t('askMsg', title, aid, value.id, wish.text), true, art)
            const answer = await waitReply(ctx, aid, value.id)
            return reply({ ok: true, value: { ...answer, request: value.id, mode } })
          }
          reply({ ok: true, value })
        } catch (err) {
          reply({ ok: false, error: String(err?.message || err) })
        }
      }
      ch.port1.onmessage = ev => {
        const m = ev.data || {}
        if (m.event) return pageEvent(m.event, m.detail)
        if (F.closing(rec)) { // its page's last edits as it went: they are the person's own
          if (GRACE_REFUSED.has(m.op)) return ch.port1.postMessage({ id: m.id, ok: false, error: 'the page is closing' })
          return handle(m)
        }
        if (!F.live(rec)) return
        if (F.hidden(rec) && !PASS_OPS.has(m.op)) return F.hold(rec, () => handle(m))
        return handle(m)
      }
      frame.contentWindow.postMessage({ __hermes_bridge: 1, kind: 'port', v: PROTOCOL, hot: true }, '*', [ch.port2])
      handHot(F.shown, rec, ch.port1)
      F.port(rec, ch.port1)
      postToPage(portRef, 'theme', { mode: hostMode(), vars: hostTheme() })
      postToPage(portRef, 'run', runInfo())
      postToPage(portRef, 'single-keys', { on: $singleKeys.get() })
      const ro = $reopen.get()
      if (ro) {
        $reopen.set(null)
        postToPage(portRef, 'open-panel', ro)
      }
      const now = live()
      // What this frame holds, not what is asked for now: the latest's may say hello after an older one was picked.
      postToPage(portRef, 'versions', { latest: now.version, shown: rec.key.endsWith(OLD_VERSION_KEY) ? rec.v : now.version })
      if (now.type === 'motion' && typeof VideoEncoder === 'function') postToPage(portRef, 'mp4', null)
      sendPins(portRef)
      if (!F.hidden(rec)) followDrafts(portRef)
      goToPart()
      if (!F.hidden(rec) && $picking.get()) { $pickOn.set(false); postToPage(portRef, 'comment-mode', commentMode()) }
    }
    const offMessage = listen(ctx, window, 'message', onMessage)
    const exit = () => { if (!F.hidden(rec)) postToPage(portRef, 'present-exit', {}) }
    presentExit.add(exit)
    const offGoto = $goto.listen(goToPart)
    const docPush = id => id === aid && postToPage(portRef, 'doc', {})
    docListeners.add(docPush)
    const sheetPush = (id, p) => id === aid && postToPage(portRef, 'sheet', p)
    sheetListeners.add(sheetPush)
    const boardPush = (id, p) => id === aid && postToPage(portRef, 'board', p)
    boardListeners.add(boardPush)
    return () => {
      sheetListeners.delete(sheetPush)
      boardListeners.delete(boardPush)
      offMessage()
      offGoto()
      presentExit.delete(exit)
      docListeners.delete(docPush)
      portRef.current = null
    }
  }, [art?.id, art?.title])
}

/** One artifact frame. Out of sight (a version loading) it stays in the viewport, invisible and inert, in
 *  our own wrapper: Chromium may defer a frame that is display:none or off screen, and SandboxedFrame takes
 *  no aria or inert props. Shown and hidden are the same element, so the swap never reloads it.
 *  `viewOnly`: on screen in place of another version that is loading, or an older one that did not load: no press or key reaches it. */
function Frame({ ctx, art, rec, F, presenting, viewOnly = false }) {
  const t = usePluginI18n(ID)
  const ref = useRef(null)
  const portRef = useRef(null)
  const wrap = useRef(null)
  const hidden = F.hidden(rec)
  const held = useValue($frameHold) > Date.now() // a hung page's process is being released: no frame now
  const pressHeld = Boolean(useValue($pickHeld)) // PickHold's turning ring says it: no "Loading…" too (V6k)
  const paper = useValue($paper) && !hidden // a PDF is being made of it
  useBridge(ref, art, ctx, portRef, rec, F)
  useLayoutEffect(() => eager(ref.current))
  // With the render that shows it (a passive effect ran after the paint: V6g, a press there hit the inert frame)
  useLayoutEffect(() => {
    if (!wrap.current) return
    wrap.current.inert = hidden || viewOnly
    // Its page keeps getting the keys until it loses the focus; losing it also commits a text being typed.
    if (viewOnly && wrap.current.contains(document.activeElement)) document.activeElement.blur()
  }, [hidden, viewOnly])
  // Presenting, it is in the browser's top layer: Hermes' status bar stacks over the page whatever z-index the frame has.
  // Again after full screen starts, which puts the whole document on top of it.
  const onTop = presenting && !hidden
  useLayoutEffect(() => {
    const el = wrap.current
    if (!onTop || !el?.showPopover) return undefined
    const show = () => { try { if (el.matches(':popover-open')) el.hidePopover(); el.showPopover() } catch {} }
    el.popover = 'manual'
    show()
    const off = listen(ctx, document, 'fullscreenchange', show)
    return () => { off(); el.popover = null }
  }, [onTop])
  return jsx('div', {
    ref: wrap,
    'aria-hidden': hidden ? 'true' : undefined,
    'data-frame': hidden ? 'pending' : 'shown',
    style: hidden
      ? { position: 'absolute', inset: 0, display: 'flex', opacity: 0, pointerEvents: 'none' }
      : onTop ? TOP_LAYER : viewOnly ? { ...VIEW_FILL, pointerEvents: 'none' } : VIEW_FILL,
    children: rec.src && !held
      ? jsx(SandboxedFrame, {
          ref,
          sandbox: SANDBOX,
          src: rec.src,
          title: art.title,
          // The letterbox around a presenting deck is chrome: core's full-window media backdrop (bg-black).
          className: onTop ? MEDIA_BACKDROP : undefined,
          style: onTop
            ? { position: 'fixed', inset: 0, width: '100vw', height: '100vh', zIndex: 2147483000, border: 0 }
            : { ...FRAME_FIT, background: C.bg, ...(paper ? { flex: 'none', width: PAPER_W } : {}) }
        })
      : jsx('div', { style: { flex: 1, display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: 13, color: C.text3 }, children: rec.err ? t('loadFailed', rec.err) : pressHeld ? null : t('loading') })
  })
}

/** One quiet line under the header (as the making band): a version that did not load while another shows
 *  ("Show vN"), or a page that stopped answering ("Reload"). */
function FrameBand({ F }) {
  const t = usePluginI18n(ID)
  const b = F.band
  if (!b) return null
  const text = b.kind === 'stalled' ? t('bandStalled') : b.kind === 'restarting' ? t('bandRestarting') : b.kind === 'stuck' ? t('bandStuck')
    : b.why === 'threw' ? t('bandThrew', b.v) : t(b.why === 'blank' ? 'bandBlank' : 'bandNoLoad', b.v, b.old)
  const act = b.kind === 'stalled' ? [t('reload'), () => F.reload()] : b.kind === 'stuck' ? [t('tryAgain'), () => F.reload()] : b.kind === 'restarting' ? null : b.old != null && b.src ? [t('bandShow', b.v), () => F.force()] : null
  return jsx(QuietBand, { text, children: act ? jsx(BandAction, { label: act[0], onClick: act[1] }) : null })
}

/** A quiet line under the header: its words, cut to one line, and its actions at the end. */
function QuietBand({ text, children }) {
  return jsxs('div', {
    role: 'status',
    'aria-live': 'polite',
    style: { display: 'flex', alignItems: 'center', gap: 8, flexShrink: 0, padding: '6px 12px', fontSize: 12, color: C.text2, borderBottom: `1px solid ${C.line}` },
    children: [
      // One height with or without the action (20px lines), so the band does not jump when it changes.
      jsx('span', { style: { overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap', flex: 1, minWidth: 0, lineHeight: '20px' }, title: text, children: text }),
      children
    ]
  })
}

function BandAction({ label, onClick, disabled = false }) {
  const [h, hp] = useHover()
  return jsx('button', {
    type: 'button',
    onClick,
    disabled,
    ...hp,
    className: TEXT_BTN,
    style: { ...font, flexShrink: 0, border: 0, padding: '0 8px', fontSize: 12, lineHeight: '20px', cursor: disabled ? 'default' : 'pointer',
      color: h && !disabled ? C.fg : C.accent, background: h && !disabled ? C.hover : 'transparent' },
    children: label
  })
}

const VERSION_FILES_NAMED = 3 // the files a version bar names; the rest as "n more"
/** What a version changed over the one before it (history.diff's changes), file by file: "index.html +2 −2,
 *  logo.png added, 2 more". A file too large to compare line by line (or not text) is "changed". */
function versionChangeText(t, changes) {
  if (!changes.length) return t('versionNoChanges')
  const one = c => c.kind === 'added' ? t('fileAdded', c.name) : c.kind === 'removed' ? t('fileRemoved', c.name)
    : c.lines ? `${c.name} +${c.added} −${c.removed}` : t('fileChanged', c.name)
  const named = changes.slice(0, VERSION_FILES_NAMED).map(one)
  if (changes.length > VERSION_FILES_NAMED) named.push(t('moreFiles', changes.length - VERSION_FILES_NAMED))
  return named.join(', ')
}

/** Restore this version: a new version with its files (history.py restore), so nothing is lost and no confirm is
 *  asked; then the newest, that one, is shown. */
async function restoreVersion(ctx, aid, n) {
  try {
    const r = await postOp(ctx, aid, 'history.restore', { version: n })
    if (!r?.ok) throw new Error(r?.error || 'not restored')
    await refresh(ctx)
    $shown.set(null)
    toast(T('versionRestored', n))
  } catch (e) {
    toast(errText(e), 'error')
  }
}

/** An older version asked for (the title menu's Versions): which one, what it changed, Back to current and Restore.
 *  `state`: 'shown', or 'loading' / 'failed' while another version is still the one on screen. */
function VersionBar({ ctx, art, v, state }) {
  const t = usePluginI18n(ID)
  const [changes, setChanges] = useState(null)
  const [busy, setBusy] = useState(false)
  useEffect(() => {
    setChanges(null)
    postOp(ctx, art.id, 'history.diff', { version: v }).then(r => setChanges(r?.changes || null)).catch(() => setChanges(null))
  }, [art.id, v])
  const text = state === 'loading' ? t('versionLoading', v) : state === 'failed' ? t('versionNotShown', v)
    : changes ? `${t('versionViewing', v)} · ${versionChangeText(t, changes)}` : t('versionViewing', v)
  return jsx(QuietBand, { text, children: [
    jsx(BandAction, { label: t('versionBack'), onClick: () => $shown.set(null) }, 'back'),
    jsx(BandAction, { label: t('versionRestore'), disabled: busy, onClick: async () => { setBusy(true); await restoreVersion(ctx, art.id, v); setBusy(false) } }, 'restore')
  ] })
}

/** Picking an element for a new comment is on: the header says so and how to leave it, in the title's place
 *  (PickHint), wherever picking started (the header's Comment with the list closed, the list's Comment, the pane
 *  beside a chat, the whole-stage list that steps aside for it). Not a band of its own: one would take its height
 *  from the frame while picking and give it back as the new comment opens, and a frame resized under an open
 *  comment left its page laid out for the smaller frame (V6c, a film: its pin off the point clicked). Esc (here,
 *  or in the page: bridge.js pick-cancel), its Cancel, or Comment again ends it; the pointer over the page is a
 *  crosshair meanwhile (bridge.js). */
function PickHint() {
  const t = usePluginI18n(ID)
  const [h, hp] = useHover()
  useEffect(() => listen(CTX, window, 'keydown', e => { if (e.key === 'Escape' && !e.isComposing) $picking.set(false) }), [])
  // The button a click armed picking with keeps no focus ring once picking ends (V6e: Esc, a key, made Chromium
  // ring the clicked Comment); one the keyboard reached keeps its focus, and its ring.
  useEffect(() => {
    const a = document.activeElement
    let mouse = false
    try { mouse = a instanceof HTMLButtonElement && !a.matches(':focus-visible') } catch {}
    return () => { if (mouse && document.activeElement === a) a.blur() }
  }, [])
  // The words the room takes, never cut mid-word (V6d at 406 px: "Click what you wa…", the Esc lost): the whole
  // hint, else its short form, else none (the icon and Cancel; the whole hint in the tooltip). Measured again
  // whenever the header's width changes.
  const box = useRef(null), words = useRef(null)
  const width = useWidth(box)
  const [fit, setFit] = useState({ width: -1, tier: 0 })
  const tier = fit.width === width ? fit.tier : 0
  useLayoutEffect(() => {
    const el = words.current
    if (el && tier < 2 && el.scrollWidth > el.clientWidth + 0.5) setFit({ width, tier: tier + 1 })
    else if (fit.width !== width) setFit({ width, tier })
  })
  const hint = t($pointing.get() ? 'pointHint' : 'pickHint')
  const text = [hint, t('pickShort'), ''][tier]
  return jsxs('div', {
    ref: box,
    role: 'status',
    'aria-live': 'polite',
    'data-ha-pick-hint': '',
    style: { display: 'flex', alignItems: 'center', gap: 8, flex: '1 1 0', minWidth: 0, padding: '0 2px', fontSize: 12, color: C.text2 },
    children: [
      jsx('span', { style: { display: 'flex', color: C.accent, flexShrink: 0 }, children: jsx(Icon, { name: 'comment', size: 14 }) }),
      jsx('span', { ref: words, style: { overflow: 'hidden', whiteSpace: 'nowrap', flex: '0 1 auto', minWidth: 0, lineHeight: '20px' }, title: hint, children: text }),
      jsx('button', {
        type: 'button',
        onClick: () => $picking.set(false),
        ...hp,
        className: TEXT_BTN,
        // Hermes' labelled button (button.tsx: variant ghost, size sm: 24 px, 12 px words, 10 px sides), coloured as the
        // header's buttons beside it (IconButton): muted, the hover's fill and words
        style: { ...font, display: 'inline-flex', alignItems: 'center', justifyContent: 'center', boxSizing: 'border-box', flexShrink: 0, height: 24, border: 0, padding: '0 10px', fontSize: 12, lineHeight: '16px', whiteSpace: 'nowrap', cursor: 'pointer', color: h ? C.fg : C.text2, background: h ? C.hover : 'transparent' },
        children: t('cancel')
      })
    ]
  })
}

const keepFrame = new Map() // artifact id -> the versions its own page saved (shown already: no reload)

const RELOAD_SAVE_WAIT_MS = 3000 // for a save that does not come: the page sends it once more as it goes
/** Reload: the page as it is stored, with what the person did in it last. */
async function reloadShown(ctx, aid) {
  const frames = [...FRAME_SETS].filter(F => F.shown?.aid === aid)
  const recs = frames.map(F => F.shown)
  frames.forEach(F => postToPage(F.view, 'finish', null))
  const until = Date.now() + RELOAD_SAVE_WAIT_MS
  while (recs.some(rec => !rec.dead && !rec.stalled && (rec.editing || rec.saving)) && Date.now() < until) await new Promise(done => later(ctx, done, 50))
  await refresh(ctx)
  if (current()?.id !== aid) return
  reloadAsked.add(aid)
  recs.forEach((rec, i) => frames[i].editing(rec, false))
  $nonce.set($nonce.get() + 1)
}

/** The frame a viewer is to show, from the one it showed before (null at first): the version it loads and its key.
 *  `own`: keepFrame's versions of this artifact. An older version (Versions) has a key of its own: the latest's
 *  frame may have been loaded at that very number and show its own later saves by now. `onScreen`: the key of the
 *  frame on screen; the latest's own, still there while an older version loads or failed to, is gone back to. */
function frameFor(before, art, shown, nonce, page, own, onScreen) {
  const wanted = shown ?? art.version
  const latest = shown === null
  const lastLatest = before?.latest ? before : before?.lastLatest?.key === onScreen ? before?.lastLatest : null
  const stays = latest && lastLatest && lastLatest.id === art.id && lastLatest.nonce === nonce && own?.has(wanted)
  const v = stays ? lastLatest.v : wanted
  return { id: art.id, v, nonce, latest, lastLatest: latest ? null : lastLatest,
    key: `${art.id}:${v}:${nonce}:${page || ''}${latest ? '' : OLD_VERSION_KEY}` }
}
const OLD_VERSION_KEY = ':old' // how the key of an older version's frame ends

/** The app's own theme, resolved to plain colors (its variables are color-mix() expressions the
 *  frame can't see), so artifact chrome wears Hermes' colors and fonts, a skin's too. */
function hostTheme() {
  const probe = document.createElement('div')
  probe.style.display = 'none'
  document.body.appendChild(probe)
  const root = getComputedStyle(document.documentElement)
  const val = v => root.getPropertyValue(v).trim() || null
  const color = v => {
    // A variable the theme does not define would resolve to the inherited text colour: send nothing then.
    if (!val(v) && !getComputedStyle(document.body).getPropertyValue(v).trim()) return null
    probe.style.color = ''
    probe.style.color = `var(${v})`
    const c = getComputedStyle(probe).color
    return c && c !== 'rgba(0, 0, 0, 0)' ? rgbText(c) : null // color(srgb …), oklch(…): as rgb() for every page
  }
  // A radius of Hermes' scale (C.rSm...: calc on --radius-scalar; --radius-sm itself is never on :root).
  const px = v => {
    probe.style.borderRadius = ''
    probe.style.borderRadius = v
    const r = getComputedStyle(probe).borderTopLeftRadius
    return /^[\d.]+px$/.test(r) ? r : null
  }
  const accent = color('--ui-accent')
  const out = {
    bg: color('--background'),
    panel: color('--ui-bg-elevated'),
    fg: color('--foreground'),
    fg2: color('--ui-text-secondary'),
    muted: color('--ui-text-tertiary'),
    line: color('--ui-stroke-secondary'),
    strong: color('--ui-stroke-primary'),
    accent,
    accentFg: readableInk(color('--dt-midground-foreground') || color('--dt-primary-foreground'), accent), // as C.onAccent
    hover: color('--ui-row-hover-background') || color('--chrome-action-hover'),
    card: color('--ui-bg-card'),
    elevated: color('--ui-bg-elevated'),
    input: color('--background'), // as C.input: --ui-bg-input stays near-white in dark skins
    bad: color('--ui-red'),
    ok: color('--ui-green'),
    warn: color('--ui-yellow'),
    selection: color('--ui-selection-background'),
    font: val('--font-sans') || getComputedStyle(document.body).fontFamily,
    mono: val('--font-mono'),
    radius: val('--radius'),
    // The radius scale resolved to px (it is calc() on a skin's scalar), for the page's chrome.
    radiusSm: px(C.rSm),
    radiusMd: px(C.rMd),
    radiusLg: px(C.rLg),
    radiusXl: px(C.rXl),
    // its button under the pointer and its menu row lit
    actionHover: color('--chrome-action-hover'),
    active: color('--ui-control-active-background')
  }
  probe.remove()
  return out
}

/** Light or dark, from the app's own background. */
/** Light or dark: Hermes' own signal first (<html data-hermes-mode>, what its previews read), else its body's
 *  colour read as real RGB (Hermes' light body computes as color(srgb 0.996 …), on a 0-1 scale), else its
 *  .dark class. */
function hostMode() {
  const de = document.documentElement, m = de.dataset?.hermesMode
  if (m === 'light' || m === 'dark') return m
  const c = anyRgb(getComputedStyle(document.body).backgroundColor)
  if (c && c[3] > 0) return modeOf(c)
  return de.classList.contains('dark') ? 'dark' : 'light'
}
function modeOf([r, g, b]) { return 0.2126 * r + 0.7152 * g + 0.0722 * b < 128 ? 'dark' : 'light' }

const toLin = c => c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4
const toGam = c => c <= 0.0031308 ? 12.92 * c : 1.055 * Math.max(0, c) ** (1 / 2.4) - 0.055

/** WCAG contrast ratio of two [r, g, b] (0-255) colours, 1 to 21. */
function contrastRatio(first, second) {
  const luminance = ([r, g, b]) => 0.2126 * toLin(r / 255) + 0.7152 * toLin(g / 255) + 0.0722 * toLin(b / 255)
  const [lighter, darker] = [luminance(first), luminance(second)].sort((a, b) => b - a)
  return (lighter + 0.05) / (darker + 0.05)
}

/** The theme's ink on its accent when small text reads on it (WCAG AA, 4.5:1), else black or white, whichever
 *  reads better. Colours this cannot read are kept as given. */
function readableInk(ink, accent) {
  const inkRgb = ink && cssRgb(ink), accentRgb = accent && cssRgb(accent)
  if (!inkRgb || !accentRgb || contrastRatio(inkRgb, accentRgb) >= 4.5) return ink
  return contrastRatio([0, 0, 0], accentRgb) >= contrastRatio([255, 255, 255], accentRgb) ? 'rgb(0, 0, 0)' : 'rgb(255, 255, 255)'
}
/** A CSS colour in any form Chromium computes, as [r, g, b (0-255), a (0-1)], without the DOM (the same under
 *  node): #hex, rgb()/rgba() (legacy or space syntax, numbers or %), color(srgb | srgb-linear | display-p3 …),
 *  oklab(), oklch(), and lab()/lch() by their lightness (a grey: enough to tell light from dark). null: none of
 *  these. */
function cssRgb(text) {
  const s = String(text || '').trim().toLowerCase()
  let m = /^#([0-9a-f]{3,8})$/.exec(s)
  if (m) {
    let h = m[1]
    if (h.length === 3 || h.length === 4) h = [...h].map(x => x + x).join('')
    if (h.length !== 6 && h.length !== 8) return null
    return [0, 2, 4].map(i => parseInt(h.slice(i, i + 2), 16)).concat(h.length === 8 ? parseInt(h.slice(6), 16) / 255 : 1)
  }
  m = /^([a-z-]+)\(\s*([^)]*)\)$/.exec(s)
  if (!m) return null
  const [main, al] = m[2].replace(/,/g, ' ').split('/')
  const p = main.trim().split(/\s+/).map(x => x === 'none' ? '0' : x)
  const num = (x, scale) => x == null ? NaN : x.endsWith('%') ? parseFloat(x) / 100 * scale : parseFloat(x)
  let a = al != null ? num(al.trim(), 1) : 1, rgb = null
  const fn = m[1]
  if (fn === 'rgb' || fn === 'rgba') {
    if (al == null && p.length === 4) a = num(p[3], 1)
    rgb = p.slice(0, 3).map(x => num(x, 255))
  } else if (fn === 'color') {
    const v = p.slice(1, 4).map(x => num(x, 1))
    if (p[0] === 'srgb') rgb = v.map(x => x * 255)
    else if (p[0] === 'srgb-linear') rgb = v.map(x => toGam(x) * 255)
    else if (p[0] === 'display-p3') {
      const [r, g, b] = v.map(toLin)
      rgb = [1.2249401 * r - 0.2249404 * g, -0.0420569 * r + 1.0420571 * g, -0.0196376 * r - 0.0786361 * g + 1.0982735 * b].map(x => toGam(x) * 255)
    }
  } else if (fn === 'oklab' || fn === 'oklch') {
    const L = num(p[0], 1)
    let A = num(p[1], 0.4), B = num(p[2], 0.4)
    if (fn === 'oklch') { const h = parseFloat(p[2]) * Math.PI / 180; A = num(p[1], 0.4) * Math.cos(h); B = num(p[1], 0.4) * Math.sin(h) }
    const l = (L + 0.3963377774 * A + 0.2158037573 * B) ** 3, mm = (L - 0.1055613458 * A - 0.0638541728 * B) ** 3, ss = (L - 0.0894841775 * A - 1.291485548 * B) ** 3
    rgb = [4.0767416621 * l - 3.3077115913 * mm + 0.2309699292 * ss, -1.2684380046 * l + 2.6097574011 * mm - 0.3413193965 * ss,
      -0.0041960863 * l - 0.7034186147 * mm + 1.707614701 * ss].map(x => toGam(x) * 255)
  } else if (fn === 'lab' || fn === 'lch') {
    const L = num(p[0], 100), Y = L > 8 ? ((L + 16) / 116) ** 3 : L / 903.3, g = toGam(Y) * 255
    rgb = [g, g, g]
  }
  if (!rgb || rgb.some(x => !Number.isFinite(x)) || !Number.isFinite(a)) return null
  return rgb.map(x => Math.round(Math.min(255, Math.max(0, x)))).concat(Math.min(1, Math.max(0, a)))
}
let rgbCanvas = null
/** cssRgb, or what a 1x1 canvas paints for a form it does not know (a later CSS colour syntax). */
function anyRgb(text) {
  const c = cssRgb(text)
  if (c || typeof document === 'undefined') return c
  try {
    rgbCanvas = rgbCanvas || document.createElement('canvas').getContext('2d', { willReadFrequently: true })
    rgbCanvas.clearRect(0, 0, 1, 1)
    rgbCanvas.fillStyle = 'rgba(0, 0, 0, 0)'
    rgbCanvas.fillStyle = String(text)
    rgbCanvas.fillRect(0, 0, 1, 1)
    const d = rgbCanvas.getImageData(0, 0, 1, 1).data
    return [d[0], d[1], d[2], d[3] / 255]
  } catch { return null }
}
/** A colour as rgb(r, g, b) / rgba(r, g, b, a), the form every page's own parsing knows; the text as it was
 *  when it cannot be read. */
function rgbText(text) {
  const c = anyRgb(text)
  if (!c) return text
  const a = Math.round(c[3] * 1000) / 1000
  return a < 1 ? `rgba(${c[0]}, ${c[1]}, ${c[2]}, ${a})` : `rgb(${c[0]}, ${c[1]}, ${c[2]})`
}

const replyWaiters = new Map() // request id -> () => void (poll now)
async function waitReply(ctx, aid, rid) {
  const until = Date.now() + ASK_TIMEOUT_MS
  try {
    while (Date.now() < until) {
      const r = await ctx.rest(`/artifacts/${enc(aid)}/op`, { method: 'POST', body: { op: 'reply.get', args: { request: rid } } }).catch(() => null)
      if (r?.reply) return { text: r.reply.text, data: r.reply.data }
      await new Promise(res => {
        const timer = setTimeout(res, 3000)
        replyWaiters.set(rid, () => (clearTimeout(timer), res()))
      })
    }
  } finally {
    replyWaiters.delete(rid)
  }
  throw new Error('no answer from Hermes yet; it is still in the inbox')
}

const $focusPin = atom(0) // the thread whose pin was clicked on the page (its number)

/** The picked element's rect from the page, checked: {x, y, w, h} (its box) and, from a 0.20 bridge, its first
 *  line (ly, lh, lr: where its words end), which pin spots are free (fr, fl, fw, fa, fb: pinSpot) or where in
 *  it the pin goes (px: a sheet's cell), whether any of it can be seen (vis) and the band between the page's own
 *  bars (vt, vb: commentLayout). null when malformed. */
function pickedRect(r) {
  if (!r || ![r.x, r.y, r.w, r.h].every(Number.isFinite)) return null
  const out = { x: r.x, y: r.y, w: r.w, h: r.h }
  if (Number.isFinite(r.ly) && Number.isFinite(r.lh) && r.lh > 0) Object.assign(out, { ly: r.ly, lh: r.lh })
  for (const k of ['lr', 'vt', 'vb', 'px']) if (Number.isFinite(r[k])) out[k] = r[k]
  for (const k of ['fr', 'fl', 'fw', 'fa', 'fb', 'vis', 'pt']) if (typeof r[k] === 'boolean') out[k] = r[k]
  // The page's own controls the pin keeps off (bridge.js keeps): [l, t, r, b] each, at most KEEP_MAX; the page's
  // content in sight (kc: its words' lines and pictures, contentIn), at most KC_MAX.
  for (const k of ['kp', 'kc']) {
    const list = Array.isArray(r[k]) ? r[k].slice(0, k === 'kc' ? KC_MAX : KEEP_MAX).filter(q => Array.isArray(q) && q.length === 4 && q.every(Number.isFinite) && q[2] > q[0] && q[3] > q[1]) : []
    if (list.length) out[k] = list
  }
  return out
}

// Tag names an older pick sent as its label ("div", "canvas"): never a title.
const TAG_LABEL = /^(a|article|aside|b|button|canvas|circle|code|div|em|figure|footer|form|g|h[1-6]|header|i|img|input|label|li|main|nav|ol|p|path|pre|rect|section|select|span|strong|svg|table|tbody|td|text|textarea|th|tr|ul|video)$/
/** What a comment's anchor is titled with: the part's name the page gave (its label), else its words cut at a
 *  word (40 characters), else the neutral `fallback` ("Selected part"); never a tag name. */
function anchorTitle(anchor, fallback) {
  if (!anchor) return ''
  const label = String(anchor.label || '').trim()
  if (label && !TAG_LABEL.test(label)) return label
  let s = String(anchor.text || '').trim().replace(/\s+/g, ' ')
  if (s.length > 40) {
    const c = s.slice(0, 39), i = c.lastIndexOf(' ')
    s = (i > 16 ? c.slice(0, i) : c).replace(/[\s,;:.·–-]+$/, '') + '…'
  }
  return s || fallback
}

/** Comment mode as the open page is told it: a free-form page is commented on by its words, a type's by its parts. */
const commentMode = () => ({ on: $picking.get(), words: current()?.type === 'page' && !$pointing.get(), point: $pointing.get() })

const LABEL_CHARS = 120 // a page's comment title: its section and the words

function onPageEvent(event, detail) {
  if (event === 'markdown' || event === 'pdf') return pageAnswer(event, detail)
  if (event === 'pinOpen') {
    $picking.set(false)
    openPanel()
    $focusPin.set(Number(detail?.n) || 0)
    return
  }
  if (event === 'pinLabels') {
    return $pinLabels.set(Object.fromEntries(Object.entries(detail || {}).slice(0, 500).map(([id, label]) => [id, String(label).slice(0, 40)])))
  }
  if (event === 'comment') {
    // A page's own "Comment" (a doc's selected text, a design's element, a film's point): the comment form
    // anchored there; beside the part with its pin when the page measured it (rect, as a pick's), else in the list.
    $picking.set(false)
    const rect = pickedRect(detail && detail.rect)
    if (!rect) openPanel()
    startDraft({ anchor: detail && typeof detail === 'object' ? { selector: String(detail.selector || '').slice(0, 500), text: String(detail.text || '').slice(0, 200), label: String(detail.label || '').slice(0, 40), ...(detail.tab ? { tab: String(detail.tab).slice(0, 40) } : {}) } : null, ...(rect ? { rect } : {}), k: followKey(detail) })
    return
  }
  if (event === 'pick-cancel') return $picking.set(false) // Esc in the page while picking (PickHint)
  if (event === 'comments-list') return (shelveDraft(), openPanel()) // the page's own comment control (kit.commentControl)
  if (event === 'pins-gone') return $pinsGone.set((Array.isArray(detail) ? detail : []).slice(0, 2000).map(String))
  if (event === 'pins-hide') return $pinsHidden.set(detail?.on === true)
  if (event === 'pick-start') return (shelveDraft(), $picking.set(true)) // the page's own key for Comment (hermes.pick)
  // the press held picked nothing there (the type's chrome, its ground): let go, picking stays on, as a press made there
  if (event === 'pick-none') { if ($pickHeld.get()?.n === detail?.n) dropHeld(); return }
  if (event === 'press-out') return closeBox?.() // a press in the page outside the new comment's box
  if (event === 'picked-rect') { // the element picked for a new comment moved (a scroll, a resize, a pan), or is gone
    const k = followKey(detail), r = pickedRect(detail && detail.rect)
    const moved = d => {
      if (!d?.rect || (d.k || 0) !== k) return d
      // no longer drawn (removed, a slide not shown): its pin goes until it is back; the box and its words stay
      if (detail?.gone === true) return d.gone ? d : { ...d, gone: true }
      return r && (d.gone || Object.keys(r).some(q => r[q] !== d.rect[q])) ? { ...d, rect: r, gone: false } : d
    }
    const d = $draft.get(), nd = moved(d), kept = $kept.get(), nk = kept.map(moved)
    if (nd !== d) $draft.set(nd)
    if (nk.some((x, i) => x !== kept[i])) $kept.set(nk)
    return
  }
  if (event === 'shortcuts') return $shortcutsOpen.set(true) // Ctrl+/ pressed in the page
  // a pick while picking, or an Alt+click on the page (bridge.js), which needs no Comment first
  if (event === 'picked' && ($picking.get() || detail?.alt === true)) {
    const pointed = $pointing.get() && $picking.get()
    $picking.set(false)
    const anchor = detail && typeof detail === 'object' ? { selector: String(detail.selector || '').slice(0, 500), text: String(detail.text || '').slice(0, 200), near: String(detail.near || '').slice(0, 200), label: String(detail.label || '').slice(0, LABEL_CHARS) } : null
    if (pointed) return $askBox.get() && anchor ? $askBox.set({ ...$askBox.get(), data: null, args: null, target: { label: anchorTitle(anchor, tr('selectedPart')), selector: anchor.selector, kept: anchor.text, near: anchor.near } }) : undefined
    const rect = pickedRect(detail && detail.rect)
    if (!rect) openPanel()
    startDraft({ anchor, rect, k: followKey(detail) })
  }
}
/** Which of the page's followed parts an event is of (bridge.js follow; 0: none). */
const followKey = detail => (Number.isInteger(detail?.k) && detail.k > 0 ? detail.k : 0)

function postToPage(portRef, event, detail) {
  try {
    portRef.current?.postMessage({ event, detail })
  } catch {}
}

// What a free-form page is asked to make of itself (its Markdown, its PDF): its bridge answers with an event; only
// the answer asked for here is used, so a page can't save a file or write to the clipboard this way on its own.
const MARKDOWN_WAIT_MS = 15000, PDF_WAIT_MS = 180000
const pageAnswers = new Map() // the answer's event -> resolves the one ask in flight
function pageAnswer(event, detail) {
  const resolve = pageAnswers.get(event)
  pageAnswers.delete(event)
  resolve?.(detail && typeof detail === 'object' ? detail : null)
}
function askPage(portRef, ask, detail, answer, waitMs) {
  pageAnswer(answer, null)
  return new Promise(resolve => {
    pageAnswers.set(answer, resolve)
    setTimeout(() => { if (pageAnswers.get(answer) === resolve) pageAnswer(answer, null) }, waitMs)
    postToPage(portRef, ask, detail)
  })
}
async function pageMarkdown(portRef) {
  const text = (await askPage(portRef, 'export-markdown', null, 'markdown', MARKDOWN_WAIT_MS))?.text
  return typeof text === 'string' && text.trim() ? text : null
}
async function copyPageMarkdown(portRef) {
  const text = await pageMarkdown(portRef)
  if (text && (await writeClipboard(text))) toast(T('mdCopied'))
  else toast(T('mdFailed'), 'error')
}
async function savePageMarkdown(portRef, title) {
  const text = await pageMarkdown(portRef)
  if (text) saveFile(`${title}.md`, text, 'text/markdown')
  else toast(T('exportFailed'), 'error')
}
/** A page's PDF on A4 (assets/paper.js): its frame is as wide as the paper meanwhile, under a cover. Hermes has no
 *  print dialog for a plugin's frame: the file is saved, and printed from there. */
const PAPER_W = 794
const $paper = atom(false)
async function savePagePdf(ctx, portRef, title) {
  if ($paper.get()) return
  $paper.set(true)
  try {
    const scripts = (await Promise.all(['pdf-lib.min.js', 'paper.js'].map(name => fetchVendor(ctx, name)))).map(file => file.text)
    const pdf = await askPage(portRef, 'export-pdf', { scripts, title }, 'pdf', PDF_WAIT_MS)
    if (!(pdf?.content instanceof Blob)) throw new Error(pdf?.error || 'no answer')
    saveFile(`${title}.pdf`, pdf.content, 'application/pdf')
    if (pdf.cut) toast(tr('pdfCut', Number(pdf.sheets) || 0), 'info')
    if (pdf.missing > 0) toast(tr('pdfMissing', Number(pdf.missing)), 'info')
  } catch {
    toast(T('exportFailed'), 'error')
  } finally {
    $paper.set(false)
  }
}

// hermes.hot (bridge.js): a new version loading behind the page on screen gets that page's snapshot, asked of it
// as the new one says hello. The JSON passes through here only: never stored, gone with the frames.
const HOT_MAX_CHARS = 256 * 1024
const HOT_WAIT_MS = 1000
const hotAsks = new Map() // the port of the page asked -> its answer
function hotAnswer(port, detail) {
  const json = detail?.json
  hotAsks.get(port)?.(typeof json === 'string' && json.length <= HOT_MAX_CHARS ? json : null)
}
function handHot(shown, rec, port) {
  const old = shown && shown !== rec && shown.aid === rec.aid ? shown.port : null
  const give = json => { try { port.postMessage({ event: 'hot', detail: { json } }) } catch {} }
  if (!old) return give(null)
  let given = false
  const done = json => {
    if (given) return
    given = true
    if (hotAsks.get(old) === done) hotAsks.delete(old)
    give(json)
  }
  hotAsks.set(old, done)
  setTimeout(() => done(null), HOT_WAIT_MS)
  try { old.postMessage({ event: 'hot-take', detail: null }) } catch { done(null) }
}

function sendPins(portRef) {
  postToPage(portRef, 'pins-hidden', { on: $pinsHidden.get() }) // a page's margin cards go with the bridge's marks
  const all = $comments.get()
  const roots = all.filter(c => !c.parent && !c.resolved && c.anchor?.selector)
  // A page may draw its own marks (a doc's margin cards): it gets each thread's words too.
  postToPage(portRef, 'pins', roots.map((c, i) => ({ selector: c.anchor.selector, label: String(c.anchor.label || ''), n: i + 1, id: c.id, author: c.author,
    text: String(c.text || '').slice(0, 280), kept: String(c.anchor.text || ''), near: String(c.anchor.near || ''), quote: String(c.anchor.text || '').slice(0, 80),
    replies: all.filter(r => r.parent === c.id).length, at: c.ts || null })))
}

/** What the shown page offers in the host's own chrome (hermes.chrome): its exports, Edit and View commands and shortcuts. */
function showChrome(rec) {
  $exports.set(rec.exports || [])
  $pageEdit.set(rec.edit || [])
  $pageShortcuts.set(rec.shortcuts || [])
  $pageView.set(rec.viewCommands || [])
  $pageComments.set(rec.comments === true)
}
/** hermes.chrome({edit: [...]}): the Edit commands the page handles, of those the title menu knows. */
const pageEditList = list => (Array.isArray(list) ? EDIT_COMMANDS.map(c => c.command).filter(c => list.includes(c)) : [])
/** hermes.chrome({view: [...]}): the page's View commands; a pick comes back to it as "view-command" {id}. */
const pageViewList = list => (Array.isArray(list) ? list : [])
  .filter(x => x && typeof x.id === 'string' && typeof x.label === 'string' && x.label.trim())
  .slice(0, 16).map(x => ({ id: x.id.slice(0, 40), label: x.label.trim().slice(0, 60), keys: typeof x.keys === 'string' ? x.keys.slice(0, 30) : '', on: x.on === true, disabled: x.disabled === true }))
/** hermes.chrome({exports: [{id, label, group}]}). */
const pageExportList = list => (Array.isArray(list) ? list : []).slice(0, 12).filter(x => x && typeof x.id === 'string')
  .map(x => ({ id: x.id.slice(0, 40), label: String(x.label || x.id).slice(0, 60), ...(typeof x.group === 'string' && x.group ? { group: x.group.slice(0, 40) } : {}) }))
const PAGE_SHORTCUTS_MAX = 80
/** hermes.chrome({shortcuts: [{keys, label, group}]}): the page's own shortcuts, as short plain text. */
const pageShortcutList = list => (Array.isArray(list) ? list : [])
  .filter(x => x && typeof x.keys === 'string' && typeof x.label === 'string' && x.keys.trim() && x.label.trim())
  .slice(0, PAGE_SHORTCUTS_MAX).map(x => ({ keys: x.keys.trim().slice(0, 30), label: x.label.trim().slice(0, 80),
    ...(typeof x.group === 'string' && x.group.trim() ? { group: x.group.trim().slice(0, 40) } : {}) }))

// The shell's own keys while an artifact is open: [keys, STRINGS key].
const SHELL_SHORTCUTS = [['Ctrl+/', 'keyShortcuts'], ['Esc', 'keyEscape'], ['Ctrl+Enter', 'keySendComment'], ['Alt+click', 'keyAltClick']]
/** The shortcuts dialog's lists: the shell's, then the page's own; a page row on keys the shell lists is not listed twice. */
function shortcutLists(t, pageList) {
  const shell = SHELL_SHORTCUTS.map(([keys, label]) => ({ keys, label: t(label) }))
  const taken = new Set(shell.map(s => s.keys.toLowerCase()))
  return { shell, page: pageList.filter(s => !taken.has(s.keys.toLowerCase())) }
}

/** A dialog over the window: Esc or a click outside closes it only (before the viewer's own Esc sees the key). */
function DialogBox({ ctx, label, width, onClose, children }) {
  const box = useRef(null)
  usePopupOpen()
  useFocusBack()
  useEffect(() => { box.current?.focus() }, [])
  useEffect(() => listen(ctx, window, 'keydown', e => {
    if (e.key === 'Escape') { e.stopPropagation(); onClose() }
    if (e.key !== 'Tab' || !box.current) return
    const stops = [...box.current.querySelectorAll('button:not(:disabled), input:not(:disabled), a[href]')], at = stops.indexOf(document.activeElement)
    if (at >= 0 && stops[at + (e.shiftKey ? -1 : 1)]) return
    e.preventDefault() // Tab goes round inside it
    stops.at(e.shiftKey ? -1 : 0)?.focus()
  }, true), [])
  return jsx('div', {
    role: 'dialog',
    'aria-modal': 'true',
    'aria-label': label,
    onClick: e => (e.stopPropagation(), e.target === e.currentTarget && onClose()),
    onMouseDown: e => e.stopPropagation(),
    className: SCRIM,
    style: { position: 'fixed', inset: 0, zIndex: 100, display: 'flex', alignItems: 'center', justifyContent: 'center' },
    children: jsx('div', {
      ref: box,
      tabIndex: -1,
      style: { ...font, display: 'flex', flexDirection: 'column', width, maxWidth: 'calc(100vw - 32px)', maxHeight: 'calc(100vh - 96px)', overflowY: 'auto',
        padding: 18, boxSizing: 'border-box', outline: 'none', borderRadius: C.rXl, border: `1px solid ${C.line}`, background: C.pop, boxShadow: C.shadowModal },
      children
    })
  })
}
const dialogTitle = text => jsx('div', { style: { flex: 1, minWidth: 0, fontSize: 16, fontWeight: 600, color: C.fg }, children: text })

/** Keyboard shortcuts (Ctrl+/ here or in the page, or the title menu), in the page's own groups; and whether keys
 *  without Ctrl or Alt act at all. */
function ShortcutsDialog({ ctx, onClose }) {
  const t = usePluginI18n(ID)
  const singleKeys = useValue($singleKeys)
  const { shell, page } = shortcutLists(t, useValue($pageShortcuts))
  const row = s => jsxs('div', {
    style: { display: 'flex', alignItems: 'center', gap: 12, minHeight: 30, fontSize: 13, color: C.fg },
    children: [
      jsx('span', { style: { flex: 1, minWidth: 0 }, children: s.label }),
      jsx('kbd', { style: { flexShrink: 0, padding: '1px 6px', borderRadius: C.rSm, border: `1px solid ${C.line}`, color: C.text2,
        fontFamily: 'var(--font-mono, ui-monospace, monospace)', fontSize: 12 }, children: s.keys })
    ]
  }, `${s.keys}:${s.label}`)
  const groups = [{ name: '', rows: shell }]
  for (const s of page) {
    const name = s.group || t('shortcutsPage')
    const group = groups.find(g => g.name === name)
    if (group) group.rows.push(s)
    else groups.push({ name, rows: [s] })
  }
  return jsxs(DialogBox, {
    ctx,
    label: t('shortcuts'),
    width: page.length ? 760 : 420,
    onClose,
    children: [
      jsxs('div', { style: { display: 'flex', alignItems: 'center', gap: 8, marginBottom: 8 }, children: [
        dialogTitle(t('shortcuts')),
        jsx(IconButton, { icon: 'close', title: t('close'), onClick: onClose })
      ] }),
      // as many columns of 320 px as fit: two, or one in a narrow window
      jsx('div', { style: { columnWidth: 320, columnGap: 32 }, children: groups.map(g => jsxs('div', { style: { marginBottom: 14 }, children: [
        g.name ? jsx('div', { style: { marginBottom: 4, fontSize: 12, color: C.text3, breakAfter: 'avoid' }, children: g.name }) : null,
        ...g.rows.map(row)
      ] }, g.name)) }),
      jsxs('label', { style: { display: 'flex', alignItems: 'center', gap: 8, fontSize: 13, color: C.fg, cursor: 'pointer' }, children: [
        jsx('input', { type: 'checkbox', checked: singleKeys, onChange: e => ($singleKeys.set(e.target.checked), ctx.storage.set('singleKeys', e.target.checked)) }),
        t('singleKeys')
      ] })
    ]
  })
}

/** Export (the title menu): what the page can be downloaded as; entries that name a group are one step further in. */
function ExportDialog({ ctx, items, onClose }) {
  const t = usePluginI18n(ID)
  const [group, setGroup] = useState(null)
  const rows = group
    ? items.filter(x => x.group === group).map(x => ({ key: x.id, label: x.label, run: x.run }))
    : items.filter((x, i) => !x.group || items.findIndex(y => y.group === x.group) === i)
        .map(x => (x.group ? { key: x.group, label: x.group, sub: true, run: () => setGroup(x.group) } : { key: x.id, label: x.label, run: x.run }))
  return jsxs(DialogBox, {
    ctx,
    label: t('exportMenu'),
    width: 420,
    onClose,
    children: [
      jsxs('div', { style: { display: 'flex', alignItems: 'center', gap: 8, marginBottom: 8 }, children: [
        group ? jsx(IconButton, { icon: 'back', title: t('backStep'), onClick: () => setGroup(null) }) : null,
        dialogTitle(group || t('exportMenu')),
        jsx(IconButton, { icon: 'close', title: t('close'), onClick: onClose })
      ] }),
      jsx('div', { style: { marginBottom: 4, fontSize: 12, color: C.text3 }, children: t('downloadAs') }),
      ...rows.map(x => jsxs('button', {
        type: 'button',
        onClick: x.sub ? x.run : () => (onClose(), x.run()),
        className: `${MENU_ROW} ${TEXT_BTN}`,
        style: { ...font, display: 'flex', alignItems: 'center', gap: 10, width: '100%', minHeight: 36, padding: '0 10px', border: 0, borderRadius: C.rMd, background: 'transparent',
          textAlign: 'left', fontSize: 14, color: C.fg, cursor: 'pointer' },
        children: [
          jsx(Icon, { name: 'download' }),
          jsx('span', { style: { flex: 1, minWidth: 0 }, children: x.label }),
          x.sub ? jsx(Icon, { name: 'next', size: 14 }) : null
        ]
      }, x.key))
    ]
  })
}

// ---------------------------------------------------------------- chat beside the artifact (Chat / Pop out chat)

// Where the artifact shows, and the moves between (one place each):
//   none           $chat 'off', no tile
//   beside         $chat 'split', one workspace tile right of the artifact's chat (dockClose), chat route
//   expanded       $chat 'split', $dockPos 'center': the same tile as a tab in the chat's zone, over the chat;
//                  the route stays the chat's, so its sidebar row stays lit. "Show chat" -> beside
//   page           the full page at #/hermes-artifacts: the gallery, or the artifact its route names
//                  (?artifact=<id>, a pinned route); Chat -> beside (its chat, or a new one)
//   float          $chat 'float': the floating chat over the full page
// none -> beside: openBeside/openSplit (titlebar, card, sidebar mark, entering the chat). beside -> none:
// closeBeside (the person: remembered in closedIn) or closeDock (the plugin: another chat, the page).
// beside -> expanded: expandDock; expanded -> beside: collapseDock (both a close and an open of the one tile,
// not the person's close). page -> beside: openSplit, which first brings the chat route back.
let dockClose = null // closes the artifact tile docked beside the chat (split view)
let dockClosing = false // true while the plugin closes the tile itself (its onClose is then not the person's)
let splitRun = 0 // the newest openSplit: an older one still awaiting its chat gives way
let splitWant = null // {run, id, session} while openSplit brings that artifact's chat in front

function closeDock() {
  const c = dockClose
  dockClose = null
  if (c) {
    dockClosing = true
    try {
      c()
    } catch {
    } finally {
      dockClosing = false
    }
  }
}

/** The artifact's tile right of the chat in front. A tile already there is re-opened under the same id,
 *  which Hermes refreshes in place (one tile, never two); the older disposer is dropped, not called, since
 *  the registry removes by id and would take the new tile with it. */
function dock(ctx, art, pos) {
  markClosed(art.session, false)
  if ($dockMaking.get()) fromMaking = art.id // its outline stays until the page is ready
  placeTile(pos)
  $dockMaking.set(null) // a placeholder there becomes the artifact
  openTile(ctx, art.title)
}

/** Where the tile opens in the layout the person picked ($chatMode): beside the chat, or over it (also where
 *  the window has no room beside the chat). */
const prefPos = () => ($chatMode.get() === 'expanded' || !roomBeside() ? 'center' : 'right')

/** Where a tile about to open sits: `pos` when the move names it (expand, Show chat, Pop out chat); a tile
 *  already there stays where it is (a publish, a rename refresh it in place); a new one opens in the person's
 *  layout, the popup layout with its floating chat open. A tile elsewhere than asked is closed first: the dock
 *  hint only places a tile not yet in the layout. */
function placeTile(pos) {
  const fresh = !dockClose
  let want = pos || (fresh ? prefPos() : $dockPos.get())
  if (want === 'right' && !roomBeside()) want = 'center' // no room beside the chat: over it
  if (!fresh && $dockPos.get() !== want) closeDock()
  $dockPos.set(want)
  autoExpanded = want === 'center' && $chatMode.get() !== 'expanded' && !roomBeside()
  // The popup chat as it was left over the expanded tile (not where it would cover a narrow window's artifact).
  if (!pos && fresh) $dockFloat.set(want === 'center' && popOpen.tile && !autoExpanded)
}

/** The window was resized: a pane beside the chat that no longer fits goes over the chat; one that went over
 *  it for that comes back beside it when the window has room again. */
function fitDock(ctx) {
  if (!dockClose || $chat.get() !== 'split') return
  if ($dockPos.get() === 'right' && !roomBeside()) expandDock(ctx, false)
  else if ($dockPos.get() === 'center' && autoExpanded && roomBeside()) collapseDock(ctx)
}

/** The one workspace tile beside the chat, or over it when expanded (an artifact or a being-made
 *  placeholder: DockView picks). The dock hint only places a tile not yet in the layout, so a move between
 *  'right' and 'center' closes the tile first (expandDock, collapseDock). */
function openTile(ctx, title) {
  $chat.set('split')
  tileTitle = title
  const close = host.openWorkspace(`${ID}:view`, {
    title,
    dock: { pane: 'workspace', pos: $dockPos.get() === 'center' ? 'center' : 'right' },
    // The pane's floor beside a chat, never more than the window: expanded in a window narrower than 26rem
    // the tile is the window's width, not 416 px with its right edge cut off.
    minWidth: TILE_MIN,
    render: () => jsx(DockView, { ctx }),
    onClose: () => {
      if (dockClose !== close && dockClose) return // an older tile's close: the current one stays
      dockClose = null
      // The tab's own ✕ (or ⌘W) is the person closing it in this chat.
      if (!dockClosing) markClosed($dockMaking.get() || current()?.session, true)
      $dockMaking.set(null)
      $dockPos.set('right') // a later tile opens where placeTile puts it
      $dockFloat.set(false)
      if ($chat.get() === 'split') $chat.set('off')
    }
  })
  dockClose = close
}

/** The tile's tab says what the tile shows. Its content follows the atoms (DockView), its title only an open:
 *  another artifact shown in it (a chat card, the gallery, the chat's newest), a rename, a placeholder's type
 *  once known all re-open the tile's id, which Hermes retitles in place (openWorkspace). Checked once the
 *  change has settled, so an open the same change makes (dock) is not doubled. */
let tileTitle = null // the title the tile was last opened with
let tileCheck = false
function syncTileTitle(ctx) {
  if (tileCheck) return
  tileCheck = true
  queueMicrotask(() => {
    tileCheck = false
    if (!dockClose || dockClosing || $chat.get() !== 'split') return
    const dm = $dockMaking.get()
    const m = dm ? $makings.get()[dm] : null
    const title = dm ? (m ? makingTabTitle(m) : null) : current()?.title
    if (title && title !== tileTitle) openTile(ctx, title)
  })
}

/** The artifact's own chat, attached without navigating: stored session id -> runtime id. */
async function chatRuntime(art) {
  if (!art?.session) return null
  const r = await host.request('session.resume', { session_id: art.session, source: 'desktop', omit_messages: true })
  return r?.session_id || null
}

/** The artifact's chat, as the Chat button decides: 'open' while it exists and is not archived,
 *  'gone' when it was archived or deleted, 'none' when the artifact was not made in a chat. */
async function chatState(art) {
  if (!art?.session) return 'none'
  const st = await CTX.rest(`/artifacts/${enc(art.id)}/chat`).catch(() => null)
  if (st && st.known) return st.exists && !st.archived ? 'open' : 'gone'
  try {
    return (await chatRuntime(art)) ? 'open' : 'gone'
  } catch {
    return 'gone'
  }
}

/** A new chat that refers to the artifact ("Start one now"); the artifact moves to it, so
 *  Chat, comments and Pop out chat use it from now on. */
async function newChatFor(art) {
  const r = await host.request('session.create', {
    // Empty: the agent learns which artifact this chat is for from the plugin's
    // pre_llm_call context (hidden from the chat), not from a message the person sees.
    title: art.title,
    source: 'desktop'
  })
  const stored = r?.stored_session_id || r?.session_id
  if (!stored) throw new Error(tr('errNoChat'))
  // The chat carries the artifact's name for good: an explicit title keeps Hermes' auto-title off it.
  if (r.session_id) await host.request('session.title', { session_id: r.session_id, title: art.title }).catch(() => null)
  await CTX.rest(`/artifacts/${enc(art.id)}/meta`, { method: 'POST', body: { session: stored } })
  await refresh(CTX)
  return { stored, runtime: r.session_id, created: true }
}

/** The chat to talk in: the artifact's own while it is there, else a new one referring to it. */
async function ensureChat(art) {
  if ((await chatState(art)) === 'open') {
    const runtime = await chatRuntime(art)
    if (runtime) return { stored: art.session, runtime, created: false }
  }
  return newChatFor(art)
}

/** A page's message, staged (stage_in_chat): the artifact's chat opens beside it with the
 *  text in its message box, not sent. */
async function stageInChat(ctx, art, msg) {
  const c = await ensureChat(art)
  const text = await chatNote(msg, c.stored)
  // The chat's own message box takes it: the chat beside the artifact, whichever layout was picked.
  if ($chat.get() !== 'split' || $dockPos.get() === 'center') await openSplit(ctx, current() || art, 'right')
  for (let i = 0; i < 15; i++) {
    if (await host.composer.insertText(c.stored, text, { mode: 'block' }).catch(() => false)) return 'staged'
    await new Promise(r => setTimeout(r, 200))
  }
  return (await host.composer.setDraft(c.stored, text).catch(() => false)) ? 'staged' : 'none'
}

const WISH_TEXT_MAX = 4000, WISH_ALONG_MAX = 8000 // as the server's (store.inbox_add): refused over them, never cut
/** What a page wants to tell Hermes: {text, along (what goes with it), args (as the op takes them)}, or null for any
 *  other op. Too long, or of another type of artifact: throws. */
function pageWish(art, op, a) {
  const type = /^(doc|sheet|board)\.ask$/.exec(op)?.[1]
  if (!type && op !== 'send' && op !== 'ask') return null
  if (type && type !== art.type) throw new Error(`${op} works in a ${type} only`)
  const { about, ...fields } = type ? askFields(type, a) : {}
  // a doc made into slides or a design has no words of its own: the sentence the chat gets
  const text = fields.kind === 'convert' ? tr('docConvertMsg', art.title, art.id, fields).text : typeof a?.text === 'string' ? a.text.trim() : ''
  if (!text || text.length > WISH_TEXT_MAX) throw new Error(`a message to Hermes is 1-${WISH_TEXT_MAX} characters`)
  const along = type ? fields : JSON.parse(JSON.stringify(a.data ?? null)) // as it is sent, so as it is shown
  if (JSON.stringify(along).length > WISH_ALONG_MAX) throw new Error(`what goes with a message to Hermes is at most ${WISH_ALONG_MAX} characters as JSON`)
  return { text, along, args: type ? { ...fields, text } : { text, data: along, deliver: a.deliver } }
}
/** Text with the characters nobody sees (joiners between letters or emoji aside) written out: they can hold words. */
function visibly(text) {
  const written = c => `[U+${c.codePointAt(0).toString(16).toUpperCase().padStart(4, '0')}]`
  return String(text)
    .replace(/(?<![\p{L}\p{M}\p{Extended_Pictographic}\p{Emoji_Modifier}])[\u200C\u200D]|[\u200C\u200D](?![\p{L}\p{M}\p{Extended_Pictographic}])/gu, written)
    .replace(/(?![\u200C\u200D\n\r\t])[\p{Cc}\p{Cf}\u2028\u2029\u115F\u1160\u3164\uFFA0\u2800\uFE00-\uFE0E\u{E0100}-\u{E01EF}]/gu, written)
}
/** What goes along with a message, for the person to read: a line each; '' when there is nothing. */
function alongText(along) {
  if (along === null || along === undefined) return ''
  if (typeof along !== 'object' || Array.isArray(along)) return visibly(typeof along === 'string' ? along : JSON.stringify(along))
  return Object.entries(along).filter(([, v]) => v !== undefined).map(([key, v]) => visibly(`${key}: ${typeof v === 'string' ? v : JSON.stringify(v)}`)).join('\n')
}
/** A message put in the chat's box: the person reads there what goes along too. */
function stagedText(wish) {
  const along = alongText(wish.along)
  return visibly(wish.text) + (along ? `\n\n${tr('alsoSent')}:\n${along}` : '')
}
/** What goes along, under its heading, in a box that scrolls. */
function AlsoSent({ text, height }) {
  return jsxs('div', { 'data-ha-also-sent': '', style: { marginTop: 6, fontSize: 11, color: C.text3 }, children: [
    jsx('div', { style: { fontWeight: 600 }, children: tr('alsoSent') }),
    jsx('div', { tabIndex: 0, style: { maxHeight: height, overflowY: 'auto', whiteSpace: 'pre-wrap', wordBreak: 'break-word' }, children: text })
  ] })
}

/** hermes.sample (bridge.js): one model call for the page through this plugin's RPC method page.sample
 *  (sample.py, which checks the grant and the rate again), the answer as the session event page.sampled. The
 *  first call asks in the host's own dialog (only from a click in the page); the yes stays with the artifact
 *  until its title menu takes it back. An error starts with its code: not_granted | rate_limited | unavailable. */
const SAMPLE_WAIT_MS = 120000
const SAMPLE_CODES = new Set(['not_granted', 'rate_limited', 'unavailable'])
async function pageSample(ctx, art, a, gesture) {
  const fail = (code, why) => ({ ok: false, error: `${SAMPLE_CODES.has(code) ? code : 'unavailable'}: ${why}` })
  const prompt = typeof a?.prompt === 'string' ? a.prompt : ''
  if (!prompt || prompt.length > 20000) return { ok: false, error: 'sample takes a prompt of 1-20000 characters' }
  const grants = `/artifacts/${enc(art.id)}/grants`
  if ((await ctx.rest(grants).catch(() => null))?.sample !== true) {
    if (!gesture) return fail('not_granted', 'the first model call needs a click in the page')
    if (!(await askUser('sample', String(art.title || '')))) return fail('not_granted', 'the user did not allow it')
    if ((await ctx.rest(grants, { method: 'POST', body: { sample: true } }).catch(() => null))?.sample !== true) return fail('unavailable', 'the yes could not be kept')
  }
  const session = host.state.focusedSessionId?.get?.() || (await chatRuntime(art).catch(() => null))
  if (!session) return fail('unavailable', 'open a chat with Hermes first')
  const early = new Map() // answers that came before the job id did
  let want = null, settle = null
  const off = host.onEvent(`plugin.${ID}.page.sampled`, ev => {
    const p = ev?.payload
    if (!p || typeof p.job !== 'string') return
    if (p.job === want) settle(p)
    else early.set(p.job, p)
  })
  try {
    const r = await host.request(`plugin.${ID}.page.sample`, { session_id: session, artifact: art.id, prompt,
      system: typeof a.system === 'string' ? a.system : '', json: a.json === true, max_tokens: Number.isInteger(a.maxTokens) ? a.maxTokens : null })
    if (r?.error) return fail(r.error, 'refused')
    if (typeof r?.job !== 'string') return fail('unavailable', 'this Hermes cannot run model calls for pages')
    const p = early.get(r.job) || await new Promise(resolve => {
      want = r.job
      settle = resolve
      setTimeout(() => resolve(null), SAMPLE_WAIT_MS)
    })
    if (!p) return fail('unavailable', 'no answer within 2 minutes')
    if (p.error) return fail(p.error, String(p.detail || 'the model call failed').slice(0, 300))
    return { ok: true, value: 'json' in p ? { json: p.json } : { text: String(p.text ?? '') } }
  } catch (e) {
    return fail('unavailable', String(e?.message || e).slice(0, 300))
  } finally {
    off?.()
  }
}

/** The host's own yes/no, drawn over the frame: a page can open it, never answer it. A dialog the page
 *  replaces cancels the one before (never a yes), and a new one ignores Allow for half a second, so a
 *  swap under the user's pointer can't take a click meant for the dialog before. */
function askUser(kind, text) {
  return new Promise(resolve => {
    const prev = $confirm.get()
    if (prev) prev.resolve(false)
    $confirm.set({ kind, text, at: Date.now(), resolve })
  })
}

/** The most a query dialog shows; a call longer than this can't be allowed from it (never shown cut). */
const QUERY_SHOW_MAX = 8000

/** One call as its dialog step shows it, in full: tool, args, poll tool and args, the filters' rules, and
 *  the filters that pass any text (the server's `free`; it never offers a call with invisible characters). */
function queryShown(p) {
  const j = v => JSON.stringify(v ?? {}, null, 2)
  const poll = p.poll && p.poll.tool ? p.poll : null
  const free = Array.isArray(p.free) ? p.free.map(n => `{{${n}}}`).join(', ') : ''
  const rows = [['queryTool', String(p.tool)], ['queryArgs', j(p.args)], ...(poll ? [['queryPoll', String(poll.tool)], ['queryPollArgs', j(poll.args)]] : []),
    ...(p.rules && Object.keys(p.rules).length ? [['queryRules', j(p.rules)]] : []), ...(free ? [['queryFree', free]] : [])]
  return { rows, long: rows.reduce((n, r) => n + r[1].length, 0) > QUERY_SHOW_MAX }
}

/** A dashboard's live query runs only after the user's yes in that dialog, one call per step. The call
 *  shown comes from the server (the stored call, or the args Sources tests), and each approval names the
 *  call id its own step showed in full, so what runs is exactly what the user read. A call too long to
 *  show in full is shown as such and stays off. */
async function approveQueries(ctx, aid, items, version) {
  const url = `/artifacts/${enc(aid)}/approval`
  const asked = []
  for (const it of items) {
    const body = { id: it.id, version, ...(it.args ? { args: it.args } : {}) }
    const p = await ctx.rest(url, { method: 'POST', body })
    if (!p.approved) asked.push({ body, p })
  }
  let all = true
  for (let i = 0; i < asked.length; i++) {
    const { body, p } = asked[i]
    const shown = { ...queryShown(p), step: asked.length > 1 ? `${i + 1}/${asked.length}` : '' }
    if (shown.long) {
      await askUser('queryLong', shown)
      all = false
      continue
    }
    if (!(await askUser('query', shown))) return false
    await ctx.rest(url, { method: 'POST', body: { ...body, call: p.call, allowed: true } })
  }
  return all
}

/** `hermes config set` for this plugin's MCP allowlist, in the one shape the server builds: the user pastes
 *  it into a shell, so another key, a name outside the plain charset or anything after the list is refused. */
const ALLOW_COMMAND = /^hermes (?:-p [a-z0-9][a-z0-9_-]{0,63} )?config set plugins\.entries\.hermes-artifacts\.mcp_allowlist '\[[A-Za-z0-9_.-]{1,100}(, [A-Za-z0-9_.-]{1,100})*\]'$/
const allowCommand = s => (typeof s === 'string' && s.length <= 4000 && ALLOW_COMMAND.test(s) ? s : null)

/** A dashboard's MCP server is not on the allowlist: the host's own dialog with the command (from the server,
 *  checked here again) and Copy, or the words for doing it by hand. */
async function showAllowHelp(ctx, aid) {
  const r = await ctx.rest(`/artifacts/${enc(aid)}/allowlist`)
  const servers = (Array.isArray(r?.servers) ? r.servers : []).map(s => String(s).slice(0, 100)).slice(0, 20)
  if (!servers.length) return false
  await askUser('allowlist', { servers: servers.join(', '), command: allowCommand(r?.command), managed: Boolean(r?.managed),
    config: 'plugins.entries.hermes-artifacts.mcp_allowlist' })
  return true
}

/** Copy: the toast when it worked; when the clipboard refuses or is missing, the dialog says so and the
 *  command line is selected for a copy by hand. */
async function copyCommand(text, t) {
  const cmd = allowCommand(text)
  if (!cmd) return false
  try {
    if (!(await writeClipboard(cmd))) throw new Error('no clipboard')
    toast(t('allowCopied'))
    return true
  } catch {
    const c = $confirm.get()
    if (c?.kind === 'allowlist') $confirm.set({ ...c, text: { ...c.text, copyFailed: true } })
    try {
      const el = document.querySelector('[data-allow-command]')
      if (el) window.getSelection()?.selectAllChildren(el)
    } catch {} // no document (tests) or no selection API: the message still says what to do
    return false
  }
}

function ConfirmSend() {
  const t = usePluginI18n(ID)
  const c = useValue($confirm)
  usePopupOpen(Boolean(c))
  if (!c) return null
  if (c.kind === 'allowlist') return jsx(AllowDialog, { c, t })
  const long = c.kind === 'queryLong'
  const query = c.kind === 'query' || long
  const sample = c.kind === 'sample' // c.text: the artifact's title
  const allow = query || sample
  const along = c.kind === 'send' ? alongText(c.text.along) : ''
  const title = t(long ? 'queryLongTitle' : query ? 'queryTitle' : sample ? 'sampleTitle' : 'confirmTitle') + (query && c.text.step ? ` · ${t('queryStep', c.text.step)}` : '')
  const mono = { fontFamily: 'var(--font-mono, ui-monospace, SFMono-Regular, Menlo, Consolas, monospace)' }
  // A query: each part labelled, all of it (the box scrolls); a call too long for that shows only its tool.
  const shown = c.kind === 'send' ? visibly(c.text.text) : !query ? c.text : (long ? c.text.rows.slice(0, 1) : c.text.rows).map(([k, v]) => jsxs('div', {
    style: { marginBottom: 8 }, children: [jsx('div', { style: { fontSize: 11, fontWeight: 600, color: C.text3, marginBottom: 2 }, children: t(k) }), jsx('div', { style: mono, children: v })]
  }, k))
  const done = ok => {
    if (ok && Date.now() - (c.at || 0) < 500) return
    $confirm.set(null)
    c.resolve(ok)
  }
  return jsx('div', {
    onKeyDown: e => e.key === 'Escape' && done(false),
    className: SCRIM,
    style: { position: 'absolute', inset: 0, zIndex: 30, display: 'flex', alignItems: 'center', justifyContent: 'center' },
    children: jsxs('div', {
      role: 'dialog',
      'aria-label': title,
      style: { width: 'min(440px, calc(100% - 32px))', padding: 18, borderRadius: C.rXl, border: `1px solid ${C.line}`, background: C.bg, boxShadow: C.shadowModal },
      children: [
        jsx('div', { style: { fontSize: 15, fontWeight: 600, color: C.fg, marginBottom: 6 }, children: title }),
        jsx('div', { style: { fontSize: 13, color: C.text3, marginBottom: 10 }, children: t(long ? 'queryLong' : query ? 'queryBody' : sample ? 'sampleBody' : 'confirmBody') }),
        jsx('div', { style: { maxHeight: query ? 300 : 180, overflowY: 'auto', padding: 10, borderRadius: C.rMd, background: C.hover, color: C.fg, fontSize: query ? 12 : 13, whiteSpace: 'pre-wrap', wordBreak: 'break-word' }, children: shown }),
        along ? jsx(AlsoSent, { text: along, height: 120 }) : null,
        jsxs('div', {
          style: { display: 'flex', justifyContent: 'flex-end', gap: 8, marginTop: 14 },
          children: [
            jsx('button', { type: 'button', autoFocus: true, onClick: () => done(false), className: TEXT_BTN, style: { ...font, height: 30, padding: '0 12px', border: `1px solid ${C.line}`, background: 'transparent', color: C.text2, fontSize: 13, cursor: 'pointer' }, children: t(long ? 'close' : 'cancel') }),
            // The yes is never the focused default: an Enter typed for the page must not give it.
            !long && jsx('button', { type: 'button', onClick: () => done(true), className: TEXT_BTN, style: { ...font, height: 30, padding: '0 14px', border: 0, background: C.fg, color: C.bg, fontSize: 13, cursor: 'pointer' }, children: t(allow ? 'allowQuery' : 'sendToHermes') })
          ].filter(Boolean)
        })
      ]
    })
  })
}

/** The allowlist dialog: the command in one monospace line with Copy (only a command that passes
 *  allowCommand is shown or copied), or the words for a managed install or a name no command can carry. */
function AllowDialog({ c, t }) {
  const v = c.text || {}
  const cmd = allowCommand(v.command)
  const done = () => { $confirm.set(null); c.resolve(false) }
  const btn = { ...font, height: 30, padding: '0 12px', fontSize: 13, cursor: 'pointer' }
  const title = t('allowTitle', v.servers || '')
  return jsx('div', {
    onKeyDown: e => e.key === 'Escape' && done(),
    className: SCRIM,
    style: { position: 'absolute', inset: 0, zIndex: 30, display: 'flex', alignItems: 'center', justifyContent: 'center' },
    children: jsxs('div', {
      role: 'dialog',
      'aria-label': title,
      style: { ...font, width: 'min(520px, calc(100% - 32px))', padding: 18, borderRadius: C.rXl, border: `1px solid ${C.line}`, background: C.pop, boxShadow: C.shadowModal },
      children: [
        jsx('div', { style: { fontSize: 15, fontWeight: 600, color: C.fg, marginBottom: 6, wordBreak: 'break-word' }, children: title }),
        jsx('div', { style: { fontSize: 13, color: C.text3, marginBottom: 10 }, children: cmd ? t('allowBody') : v.managed ? t('allowManaged') : t('allowManual', v.config || '') }),
        cmd && jsx('div', {
          'data-allow-command': '',
          style: { padding: '8px 10px', borderRadius: C.rMd, background: C.hover, color: C.fg, fontSize: 12, fontFamily: 'var(--font-mono, ui-monospace, monospace)',
            whiteSpace: 'pre-wrap', overflowWrap: 'anywhere', userSelect: 'all' },
          children: cmd
        }),
        cmd && v.copyFailed && jsx('div', { role: 'status', style: { fontSize: 12, color: C.text2, marginTop: 8 }, children: t('allowCopyFailed') }),
        jsxs('div', {
          style: { display: 'flex', justifyContent: 'flex-end', gap: 8, marginTop: 14 },
          children: [
            jsx('button', { type: 'button', autoFocus: !cmd, onClick: done, className: TEXT_BTN, style: { ...btn, border: `1px solid ${C.line}`, background: 'transparent', color: C.text2 }, children: t('close') }),
            cmd && jsx('button', { type: 'button', autoFocus: true, onClick: () => copyCommand(cmd, t), className: TEXT_BTN, style: { ...btn, border: 0, background: C.fg, color: C.bg }, children: t('allowCopy') })
          ].filter(Boolean)
        })
      ].filter(Boolean)
    })
  })
}

/** Chat: the chat the artifact was made in, with the artifact docked to its right (a main-area
 *  workspace tile, not the right rail), or over the chat with the chat floating over it when that is the
 *  layout the person picked ($chatMode; `pos` names one for this open only). Older desktops without
 *  openWorkspace get the floating chat over the full page. */
async function openSplit(ctx, art, pos) {
  if (typeof host.openWorkspace !== 'function') {
    $chat.set('float')
    return
  }
  const run = ++splitRun
  // Its chat is already the focused one (the titlebar button, a pinned row's icon, "Show chat" after an
  // expand): dock at once; the check and reopen below take seconds and would only bring back the same chat.
  // The focused stored session stays the chat's while a page shows (Hermes keeps the selection off chat
  // routes), so the chat is on screen only on its own route: from the full page, go back to it first, or
  // the tile would dock beside the Artifacts page (the full page and the tile showing the same artifact).
  const here = art.session && host.state?.focusedStoredSessionId?.get?.() === art.session
  // Until it docks, entering that chat leaves the tile to this call (enter() would dock the chat's newest).
  const give = () => { if (splitWant?.run === run) splitWant = null }
  if (here) {
    splitWant = { run, id: art.id, session: art.session }
    if (!onChatRoute(art.session)) host.navigate(`/${enc(art.session)}`)
  } else {
    try {
      const c = await ensureChat(art)
      if (run !== splitRun) return
      splitWant = { run, id: art.id, session: c.stored }
      await host.openSession(c.stored)
    } catch (err) {
      give()
      if (run === splitRun) {
        $chat.set('float')
        toast(errText(err), 'error')
      }
      return
    }
    if (run !== splitRun) return give()
  }
  give()
  // In the other layout than the one asked for (expanded over the chat, Chat means beside it again): moved.
  // No room beside the chat: over it.
  const want = (pos || prefPos()) === 'right' && !roomBeside() ? 'center' : pos || prefPos()
  if (dockClose && $dockPos.get() !== want) closeDock()
  // Entering the chat may have docked another of its artifacts (its newest): this one is asked for.
  if ($selected.get() !== art.id) openArtifact(ctx, art.id)
  // Entering the chat may have docked it already (the route change runs enter()): one tile either way.
  if (!(dockClose && $chat.get() === 'split' && $selected.get() === art.id && !$dockMaking.get())) dock(ctx, art, want)
  // Expanded: its popup chat as the person left it there (see placeTile).
  if (want === 'center') $dockFloat.set(popOpen.tile && !autoExpanded)
}

/** ⤢ in the docked pane: the same tile over its chat (a tab in the chat's zone that takes the whole chat
 *  area), on the chat's own route: the chat's sidebar row stays the lit one and the Artifacts row does not
 *  light (an extension route would light neither the chat nor keep it "in the chat"). Not the person's
 *  close: the chat keeps its artifact. With `float`, the chat floats over it (Pop out chat). A being-made
 *  placeholder moves the same way. */
function expandDock(ctx, float = false) {
  const making = $dockMaking.get()
  const art = current()
  if ((!art && !making) || !dockClose || $dockPos.get() === 'center') return
  closeDock() // Hermes remembers the beside tile's width (rememberPaneShare) for the way back
  if (making) dockMaking(ctx, making, 'center')
  else dock(ctx, art, 'center')
  $dockFloat.set(float)
}

/** "Show chat" on the expanded tile: back beside the chat, at the width it had. */
function collapseDock(ctx) {
  if ($dockPos.get() !== 'center') return
  const making = $dockMaking.get()
  const art = current()
  closeDock() // resets $dockPos to 'right'
  if (making) dockMaking(ctx, making, 'right')
  else if (art) dock(ctx, art, 'right')
}

// The two chat layouts, as the person picks them (remembered in $chatMode for the next artifact):
/** The chat with the artifact beside it ("Show chat" on the expanded tile, the floating chat's own button). */
function chatDocked(ctx) {
  setChatMode('docked')
  if (!roomBeside() && $dockPos.get() === 'center') { // no room beside: the chat floats over it instead
    autoExpanded = true
    return $dockFloat.set(true)
  }
  $dockFloat.set(false)
  // Its own chat's tab in front first: closing the expanded tile would front the tab beside it, another session
  // stacked in the chat's zone (V6v).
  const owner = dockOwner()
  if (owner && $dockPos.get() === 'center') host.openSession?.(owner)?.catch?.(() => {})
  collapseDock(ctx)
}

/** The artifact over the chat's area with the chat floating over it (Pop out chat beside the chat; on the
 *  expanded tile it opens or closes the floating chat, closing it keeps the layout). */
function chatPopup(ctx) {
  if ($dockPos.get() === 'center' && dockClose) {
    if ($dockFloat.get()) return (setPop('tile', false), $dockFloat.set(false))
    if (!autoExpanded) setChatMode('expanded')
    setPop('tile', true)
    return $dockFloat.set(true)
  }
  setChatMode('expanded')
  setPop('tile', true)
  expandDock(ctx, true)
}

/** The full page's two: Chat (its chat with the artifact beside it) and Pop out chat (floating over the page). */
function pageDocked(ctx, art) {
  setChatMode('docked')
  return openSplit(ctx, art, 'right')
}
function pagePopup() {
  $chat.set($chat.get() !== 'float' ? 'float' : 'off')
}

const shownText = m => String(m.text || '').replace(/^\[artifact: [^\]]*\]\s*/, '')

function ChatMessage({ m }) {
  const mine = m.role === 'user'
  const Md = SDK.MessageTextContent
  return jsx('div', {
    style: { display: 'flex', justifyContent: mine ? 'flex-end' : 'flex-start' },
    children: jsx('div', {
      style: {
        maxWidth: mine ? '85%' : '100%',
        padding: mine ? '8px 12px' : '2px 0',
        borderRadius: C.rLg,
        background: mine ? C.hover : 'transparent',
        color: C.fg,
        fontSize: 14,
        lineHeight: 1.5,
        whiteSpace: Md && !mine ? 'normal' : 'pre-wrap',
        wordBreak: 'break-word',
        opacity: m.pending ? 0.7 : 1
      },
      children: Md && !mine ? jsx(Md, { text: shownText(m), media: false }) : shownText(m)
    })
  })
}

// The element a floating chat finds its way back from (Viewer's and the placeholder's root), and the
// Pop out chat control in that view's header: focus goes back there when the chat closes and what opened it
// is gone (the tile was re-opened in the other layout).
const CHAT_ROOT = 'data-ha-chat-root'
const POPOUT_CONTROL = 'data-ha-popout'

/** Pop out chat: the artifact's chat floating over it (the full page, or the tile over the chat in the
 *  popup layout), or with `sid` a chat with nothing made yet (the being-made placeholder). Reads the
 *  transcript (session.history) and sends with prompt.submit, so it is the same conversation the chat view
 *  shows. Esc or its x closes it (onClose) and gives the focus back; its other button is the chat beside
 *  the artifact (onDock). */
const COMPOSER_MAX_PX = 6 * 21 // six lines of 14 px text at line-height 1.5
const CHAT_END_PX = 48 // this near the foot of the list counts as at the latest message

function FloatingChat({ ctx, art = null, sid = null, onClose, onDock }) {
  const t = usePluginI18n(ID)
  const busyMap = useValue(host.state.busyBySession)
  const [rid, setRid] = useState(null)
  const [msgs, setMsgs] = useState([])
  const boxField = `chat:${art ? art.id : sid}`
  const [text, setText] = useKeptWords(boxField)
  const [ready, setReady] = useState(false)
  const [err, setErr] = useState(null)
  const [waiting, setWaiting] = useState(false)
  const [state, setState] = useState(null)
  const sentAt = useRef(0)
  const madeChat = useRef(null) // the stored id of a chat this popup made (its note goes to that chat)
  const listRef = useRef(null)
  const boxRef = useRef(null)
  const inputRef = useRef(null)
  const opener = useRef(null)
  const session = art ? art.session : sid
  const load = async id => {
    const r = await host.request('session.history', { session_id: id })
    const list = (r?.messages || []).filter(m => (m.role === 'user' || m.role === 'assistant') && String(m.text || '').trim())
    setMsgs(list.slice(-60))
    return list
  }
  useEffect(() => {
    let live = true
    setReady(false)
    setErr(null)
    ;(async () => {
      try {
        const st = art ? await chatState(art) : sid ? 'open' : 'none'
        if (!live) return
        setState(st)
        const id = st === 'open' ? await chatRuntime(art || { session: sid }) : null
        if (!live) return
        setRid(id)
        if (id) await load(id)
      } catch (e) {
        if (live) setErr(errText(e))
      } finally {
        if (live) setReady(true)
      }
    })()
    return () => {
      live = false
    }
  }, [art?.id, session])
  // What had the focus when it opened (the control that opened it); the caret goes to its message box.
  useEffect(() => {
    try { opener.current = document.activeElement || null } catch {}
  }, [])
  useEffect(() => {
    if (ready) try { inputRef.current?.focus?.() } catch {}
  }, [ready])
  const close = () => {
    let back = null
    try {
      const o = opener.current
      back = o && o.isConnected && o !== document.body && !boxRef.current?.contains?.(o) ? o
        : boxRef.current?.closest?.(`[${CHAT_ROOT}]`)?.querySelector?.(`[${POPOUT_CONTROL}]`) || null
    } catch {}
    onClose()
    try { back?.focus?.() } catch {}
  }
  const ping = useValue($chatPing)
  useEffect(() => {
    if (!ping || !rid) return
    sentAt.current = Date.now()
    setWaiting(true)
    load(rid).catch(() => {})
  }, [ping])
  const running = Boolean(rid && busyMap && busyMap[rid])
  // While Hermes answers: pull the transcript until the turn ends (busy flag off, an answer after ours).
  useEffect(() => {
    if (!rid || !(waiting || running)) return undefined
    return every(ctx, async () => {
      const list = await load(rid).catch(() => null)
      const last = list && list[list.length - 1]
      if (!running && Date.now() - sentAt.current > 4000 && last && last.role === 'assistant') setWaiting(false)
      if (Date.now() - sentAt.current > ASK_TIMEOUT_MS) setWaiting(false)
    }, 1500)
  }, [rid, waiting, running])
  // Kept at the latest message while it is in view; scrolled up, a new message leaves the place read and
  // Scroll to bottom (Hermes' own control) brings it back.
  const [atEnd, setAtEnd] = useState(true)
  const onScroll = () => {
    const el = listRef.current
    if (el) setAtEnd(el.scrollHeight - el.scrollTop - el.clientHeight < CHAT_END_PX)
  }
  const toEnd = () => {
    const el = listRef.current
    if (el) el.scrollTop = el.scrollHeight
    setAtEnd(true)
  }
  useEffect(() => { if (atEnd) toEnd() }, [msgs.length, waiting])
  // The message box grows with its words up to COMPOSER_MAX_PX (six lines), then scrolls; empty again, it is
  // back to its two lines.
  useLayoutEffect(() => {
    const el = inputRef.current
    if (!el?.style) return
    el.style.height = 'auto'
    const h = Math.min(el.scrollHeight, COMPOSER_MAX_PX)
    el.style.height = `${h}px`
    el.style.overflowY = el.scrollHeight > COMPOSER_MAX_PX ? 'auto' : 'hidden'
  }, [text])
  const send = async () => {
    const body = text.trim()
    if (!body) return
    let id = rid
    if (!id) {
      if (!art) return
      try {
        const c = await ensureChat(art)
        id = c.runtime
        madeChat.current = c.stored
        setRid(id)
        setState('open')
        await load(id).catch(() => {})
      } catch (e) {
        setErr(errText(e))
        return
      }
    }
    setText('')
    const bubble = { role: 'user', text: body, pending: true }
    setMsgs(m => [...m, bubble])
    setAtEnd(true) // what was just sent is shown
    sentAt.current = Date.now()
    setWaiting(true)
    try {
      if (art) askedEdit(art) // words written over the artifact ("Describe the change you want…")
      // A chat with nothing made yet takes the words as they are; an artifact's chat learns which one.
      await host.request('prompt.submit', { session_id: id, text: art ? await chatNote(t('sendMsg', art.title, art.id, body), madeChat.current || art.session) : body })
    } catch (e) {
      setErr(errText(e))
      setWaiting(false)
      setMsgs(m => m.filter(x => x !== bubble))
      if (!wordsAway.get(boxField)) setText(body) // not over what was typed meanwhile
    }
  }
  return jsxs('div', {
    ref: boxRef,
    role: 'dialog',
    'aria-label': t('popupLabel'),
    onKeyDown: e => {
      if (e.key !== 'Escape' || e.nativeEvent?.isComposing) return
      e.stopPropagation()
      close()
    },
    style: { position: 'absolute', right: 16, bottom: 16, zIndex: 25, width: 'min(440px, calc(100% - 32px))', height: 'min(600px, calc(100% - 72px))', display: 'flex', flexDirection: 'column', borderRadius: C.rXl, border: `1px solid ${C.line}`, background: C.bg, boxShadow: C.shadowModal, overflow: 'hidden' },
    children: [
      jsxs('div', {
        style: { display: 'flex', justifyContent: 'flex-end', gap: 2, padding: '8px 8px 0' },
        children: [
          // Its own glyph (the chat panel beside the artifact), not the header's Expand. Without a chat yet
          // there is nothing to put beside it: off, and its tooltip says how a chat starts.
          // a pane header's buttons, Hermes' 24 px (V6w: 30 px here)
          ready && !rid
            ? jsx(IconButton, { icon: 'beside', title: t('popInNoChat'), disabled: true, small: true })
            : jsx(IconButton, { icon: 'beside', title: t('popIn'), disabled: !ready, onClick: onDock, small: true }),
          jsx(IconButton, { icon: 'close', title: t('close'), onClick: close, small: true })
        ]
      }),
      jsxs('div', {
        style: { position: 'relative', flex: 1, minHeight: 0, display: 'flex', flexDirection: 'column' },
        children: [
          jsxs('div', {
            ref: listRef,
            onScroll,
            style: { flex: 1, minHeight: 0, overflowY: 'auto', padding: '4px 18px 12px', display: 'flex', flexDirection: 'column', gap: 12 },
            children: [
              !ready ? jsx('div', { style: { fontSize: 13, color: C.text3 }, children: t('loading') }) : null,
              ready && !rid && (state === 'gone' || state === 'none')
                ? jsx('div', { style: { margin: 'auto', textAlign: 'center', fontSize: 13, color: C.text3, lineHeight: 1.5 }, children: t(state === 'gone' ? 'chatGone' : 'noChat') })
                : null,
              ...msgs.map((m, i) => jsx(ChatMessage, { m }, m.row_id || i)),
              waiting || running ? jsx('div', { style: { fontSize: 13, color: C.text3 }, children: t('working') }) : null,
              err ? jsx('div', { style: { fontSize: 12, color: C.danger }, children: err }) : null
            ]
          }),
          // Hermes' own jump control (its thread-jump-button classes), centred over the list's foot.
          atEnd
            ? null
            : jsxs('button', {
                type: 'button',
                'data-state': 'in',
                'aria-label': t('scrollToBottom'),
                onClick: toEnd,
                className: 'thread-jump-button absolute left-1/2 z-20 flex h-8 items-center gap-1.5 rounded-full border bg-(--composer-fill) px-3 text-xs font-medium backdrop-blur-[0.75rem] border-border/65 text-muted-foreground hover:text-foreground',
                style: { ...font, position: 'absolute', left: '50%', bottom: 8, transform: 'translateX(-50%)', zIndex: 20, height: 32, display: 'flex', alignItems: 'center', gap: 6,
                  padding: '0 12px', borderRadius: 999, border: `1px solid ${C.line}`, background: C.bg, boxShadow: C.shadowPop, color: C.text2, fontSize: 12, fontWeight: 500, whiteSpace: 'nowrap', cursor: 'pointer' },
                children: [jsx(Icon, { name: 'down', size: 14 }), jsx('span', { children: t('scrollToBottom') })]
              })
        ]
      }),
      jsx('div', {
        style: { padding: 12 },
        children: jsxs('div', {
          // Hermes' composer: the box is the field (desktop-input-chrome: its border lights while the caret is
          // in it), the textarea inside has no frame of its own.
          className: 'desktop-input-chrome',
          style: { borderWidth: 1, borderStyle: 'solid', borderRadius: C.rXl, padding: '10px 12px 8px' },
          children: [
            jsx('textarea', {
              ref: inputRef,
              value: text,
              rows: 2,
              // its height follows its words (the layout effect above); this is where it starts
              disabled: !ready,
              'aria-label': t('describeChange'),
              placeholder: t('describeChange'),
              onChange: e => setText(e.target.value),
              onKeyDown: e => {
                if (e.key === 'Enter' && !e.shiftKey && !e.nativeEvent.isComposing) {
                  e.preventDefault()
                  send()
                }
              },
              className: 'outline-none',
              style: { ...font, display: 'block', width: '100%', resize: 'none', border: 0, background: 'transparent', color: C.fg, fontSize: 14, lineHeight: 1.5, maxHeight: COMPOSER_MAX_PX }
            }),
            jsxs('div', {
              style: { display: 'flex', alignItems: 'center', justifyContent: 'flex-end', gap: 6 },
              children: [
                jsx('button', {
                  type: 'button',
                  title: t('send'),
                  'aria-label': t('send'),
                  disabled: !ready || !text.trim(),
                  onClick: send,
                  className: ICON_BTN,
                  style: { width: 30, height: 30, border: 0, display: 'inline-flex', alignItems: 'center', justifyContent: 'center', cursor: 'pointer', background: text.trim() ? C.fg : C.hover, color: text.trim() ? C.bg : C.text3 },
                  children: jsx(Icon, { name: 'enter' })
                })
              ]
            })
          ]
        })
      })
    ]
  })
}

// ---------------------------------------------------------------- header (title menu, Chat, Comment, close)

/** The part of the window `el` can be seen in: the window, cut by every ancestor that clips it (overflow other
 *  than visible: a scrolled gallery, a pane). An absolutely placed box is clipped only from its containing block
 *  out: a box between them that scrolls (the folder chips' row, its menu hung from outside it) does not cut it. */
function visibleBox(el) {
  let box = { top: 0, left: 0, right: window.innerWidth || 0, bottom: window.innerHeight || 0 }
  let holder = el && getComputedStyle(el).position === 'absolute' ? el.offsetParent : null
  for (let p = el?.parentElement; p && p !== document.body && p !== document.documentElement; p = p.parentElement) {
    if (holder && p !== holder) continue
    const cs = getComputedStyle(p)
    holder = cs.position === 'absolute' ? p.offsetParent : null
    if (cs.overflowX === 'visible' && cs.overflowY === 'visible') continue
    const b = p.getBoundingClientRect()
    box = { top: Math.max(box.top, b.top), left: Math.max(box.left, b.left), right: Math.min(box.right, b.right), bottom: Math.min(box.bottom, b.bottom) }
  }
  return box
}

const FIT_MARGIN = 8 // the least room a popup keeps from the edge it would cross
/** Where a popup goes so all of it can be seen. It is laid out under its anchor (`below`: top of the popup
 *  from the anchor's top, in px; `gap` between them). `pop` and `anchor` are rects, `box` the visible part
 *  of the window (visibleBox). It flips above the anchor when it does not fit below and there is more room
 *  above; if it fits on neither side it takes the larger and scrolls (maxHeight). Sideways it is shifted
 *  back inside. Returns {top, maxHeight (null: no limit), dx}. Pure: tested without a DOM. */
function fitPopup(pop, anchor, box, below, gap = 6) {
  const h = pop.bottom - pop.top
  const roomBelow = box.bottom - FIT_MARGIN - (anchor.top + below)
  const roomAbove = anchor.top - gap - (box.top + FIT_MARGIN)
  let top = below, maxHeight = null
  if (h > roomBelow) {
    if (roomAbove > roomBelow) {
      const hh = Math.min(h, Math.max(0, roomAbove))
      top = -gap - hh
      if (hh < h) maxHeight = hh
    } else maxHeight = Math.max(0, roomBelow)
  }
  let dx = 0
  if (pop.right > box.right - FIT_MARGIN) dx = box.right - FIT_MARGIN - pop.right
  if (pop.left + dx < box.left + FIT_MARGIN) dx = box.left + FIT_MARGIN - pop.left
  return { top, maxHeight, dx }
}

/** Keeps an absolutely placed popup (`ref`, laid out at `top: below` under its positioned parent) inside
 *  what can be seen: placed on mount and again whenever its size changes (a confirm row, a submenu). */
function useFit(ref, below, gap = 6) {
  useLayoutEffect(() => {
    const el = ref.current
    if (!el || typeof window === 'undefined') return undefined
    let busy = false
    const place = () => {
      if (busy) return
      busy = true
      try {
        el.style.top = `${below}px`
        el.style.maxHeight = ''
        el.style.overflowY = ''
        el.style.translate = ''
        const parent = el.offsetParent || el.parentElement
        if (!parent) return
        const f = fitPopup(el.getBoundingClientRect(), parent.getBoundingClientRect(), visibleBox(el), below, gap)
        el.style.top = `${f.top}px`
        if (f.maxHeight != null) {
          el.style.maxHeight = `${f.maxHeight}px`
          el.style.overflowY = 'auto'
        }
        if (f.dx) el.style.translate = `${f.dx}px 0`
      } finally {
        busy = false
      }
    }
    place()
    let ro = null
    try {
      ro = new ResizeObserver(() => place())
      ro.observe(el)
    } catch {}
    const offResize = listen(CTX, window, 'resize', place)
    return () => {
      ro?.disconnect()
      offResize?.()
    }
  }, [below])
}

/** The host's menus open now (PopMenu): while any is, MenuCover lies over the artifact's page. */
const $hostMenus = atom(0)
/** Over the stage while a menu of the host's is open: a press there only closes the menu (PopMenu's press outside),
 *  as anywhere else outside it; the page under it gets nothing (V6h: the title menu closed and the doc's block got
 *  the caret). */
function MenuCover() {
  return useValue($hostMenus) > 0 ? jsx('div', { 'data-menu-cover': '', style: { position: 'absolute', inset: 0, zIndex: 26 } }) : null
}

function PopMenu({ items, onClose, align = 'left', width = 260, back = null }) {
  const ref = useRef(null)
  useFit(ref, 38)
  usePopupOpen()
  useFocusBack(back)
  useEffect(() => {
    // The button that opened it toggles it: a press there is left to its click, so the menu
    // closes instead of closing on mousedown and reopening on click.
    const opener = document.activeElement && document.activeElement !== document.body ? document.activeElement : null
    // A press outside only closes the menu: it and its click reach nothing under it (V6d: a template tile under
    // the folder chip's menu started a new chat). The click it makes is caught once, as its mouseup ends.
    let offClick = null
    const off = e => {
      if (ref.current?.contains(e.target) || (opener && opener.contains(e.target))) return
      e.preventDefault(); e.stopPropagation()
      const swallow = c => { c.preventDefault(); c.stopPropagation() }
      const offC = listen(CTX, window, 'click', swallow, true), offUp = listen(CTX, window, 'mouseup', () => { offUp(); later(CTX, offC, 0) }, true)
      // Its release may never come here (MenuCover gone with the menu: it lands in the page's frame), so the next
      // press ends it too: else that press's click was swallowed for up to a second (V6i N9: the title menu did not
      // open again within ~600 ms).
      let offNext = () => {}
      const arm = later(CTX, () => { offNext = listen(CTX, window, 'mousedown', () => offClick(), true) }, 0)
      offClick = () => { offC(); offUp(); arm(); offNext() }
      onClose()
    }
    const esc = e => e.key === 'Escape' && onClose()
    // A press in the artifact's page is outside it too: MenuCover takes it in this document.
    $hostMenus.set($hostMenus.get() + 1)
    // Armed after this press; a menu gone before then must not leave the listener behind. Before anything under
    // it (the capture phase): a handler of the host's or the page's own that stops the press or the key never
    // keeps the menu open.
    let offDown = null
    const disarm = later(CTX, () => { offDown = listen(CTX, window, 'mousedown', off, true) }, 0)
    const offEsc = listen(CTX, window, 'keydown', esc, true)
    return () => {
      $hostMenus.set($hostMenus.get() - 1)
      disarm()
      offDown?.()
      offEsc()
      // the press that closed it still has its click to come: that listener outlives the menu until then
      if (offClick) later(CTX, offClick, 1000)
    }
  }, [])
  return jsx('div', {
    ref,
    style: { position: 'absolute', [align]: 0, top: 38, zIndex: 40, width, padding: 6, borderRadius: C.rLg, border: `1px solid ${C.line}`, background: C.pop, boxShadow: C.shadowPop },
    children: items.filter(Boolean).map((it, i) =>
      it.sep
        ? jsx('div', { style: { height: 1, margin: '6px 4px', background: C.hair } }, `s${i}`)
        : it.header
          ? jsxs('div', { style: { padding: '6px 10px 8px', fontSize: 13, lineHeight: 1.4 }, children: [jsx('div', { style: { color: C.text2 }, children: it.header }), it.sub ? jsx('div', { style: { color: C.text3 }, children: it.sub }) : null] }, `h${i}`)
          : it.input
            ? jsx('input', {
                key: it.key || 'input',
                autoFocus: true,
                value: it.value,
                placeholder: it.placeholder,
                onChange: e => it.onChange(e.target.value),
                // Enter's own default stays here: the menu closes on it and the focus goes back to the button that
                // opened it, which that same press would otherwise click (the menu drawn again over its card)
                onKeyDown: e => { if (e.key === 'Enter' && it.onEnter) { e.preventDefault(); it.onEnter() } },
                'aria-label': it.placeholder,
                className: INPUT,
                style: { ...font, width: '100%', boxSizing: 'border-box', height: 34, margin: '2px 0 4px', padding: '0 12px', borderWidth: 1, borderStyle: 'solid', color: C.fg, fontSize: 13 }
              })
            : jsx(MenuRow, { it }, it.key || it.label)
    )
  })
}

function MenuRow({ it }) {
  const [h, hp] = useHover()
  return jsxs('button', {
    type: 'button',
    disabled: it.disabled,
    onClick: it.onClick,
    ...hp,
    // Hermes' menu rows (components/ui/menu.ts): no outline, the row lit while it has the focus. So no inline
    // background but the hover's (an inline one would hide the focus's).
    className: MENU_ROW,
    style: {
      ...font,
      display: 'flex',
      alignItems: 'center',
      gap: 10,
      width: '100%',
      minHeight: 34,
      padding: '0 10px',
      border: 0,
      borderRadius: C.rMd,
      textAlign: 'left',
      fontSize: 14,
      cursor: it.disabled ? 'default' : 'pointer',
      color: it.danger ? C.danger : it.disabled ? C.text4 : C.fg,
      background: h && !it.disabled ? C.rowHover : undefined
    },
    children: [
      it.box
        // Hermes' CheckboxMark: 16 px, its rounded-sm, its 14 px check
        ? jsx('span', { style: { width: 16, height: 16, boxSizing: 'border-box', flexShrink: 0, borderRadius: C.rSm, border: `1px solid ${it.checked ? C.fg : C.line}`, background: it.checked ? C.fg : 'transparent', display: 'flex', alignItems: 'center', justifyContent: 'center', color: C.bg }, children: it.checked ? jsx(Icon, { name: 'check', size: 14 }) : null })
        : it.icon ? jsx(Icon, { name: it.icon }) : null,
      jsxs('span', { style: { flex: 1, minWidth: 0, display: 'flex', flexDirection: 'column' }, children: [
        // wrap: a sentence (a refusal), read whole on as many lines as it takes, never cut
        jsx('span', { style: it.wrap ? { padding: '7px 0', lineHeight: 1.35, overflowWrap: 'anywhere' } : { whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }, children: it.label }),
        it.sub2 ? jsx('span', { style: { fontSize: 11.5, color: C.text3, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }, children: it.sub2 }) : null
      ] }),
      it.right ? jsx('span', { style: { fontSize: 12, color: C.text3 }, children: it.right }) : null,
      it.sub ? jsx(Icon, { name: 'next', size: 14 }) : null,
      it.checked && !it.box ? jsx(Icon, { name: 'check', size: 14 }) : null
    ]
  })
}

function fmtSize(n) {
  if (n == null) return ''
  if (n < 1024) return `${n} B`
  if (n < 1024 * 1024) return `${(n / 1024).toFixed(1)} kB`
  return `${(n / 1024 / 1024).toFixed(1)} MB`
}

// Edit in the title menu: each command goes to the page as its key press (bridge.js "edit").
const EDIT_COMMANDS = [{ command: 'undo', icon: 'undo', keys: 'Ctrl+Z' }, { command: 'redo', icon: 'redo', keys: 'Ctrl+Shift+Z' },
  { command: 'find', icon: 'search', keys: 'Ctrl+F' }]
/** The Edit commands the shown page said it handles (hermes.chrome({edit})); none: no Edit menu. */
const editMenuCommands = pageEdit => EDIT_COMMANDS.filter(c => pageEdit.includes(c.command))

/** What a version did, from history.py's summary: created, restored from vN, an edit kept beside a newer version (and that
 *  one again after it), or the parts it changed. */
function versionSummaryText(t, summary) {
  if (!summary) return ''
  if (summary.what === 'restored') return t('versionRestoredFrom', summary.restored)
  if (summary.what === 'kept') return t('versionKept')
  if (summary.what === 'again') return t('versionAgain', summary.restored)
  if (summary.what === 'created') return t('versionCreated')
  if (summary.what === 'described') return summary.text
  // A design system's edit says itself whole ("Renamed ink → ink-strong", "Edited README").
  const ds = (summary.things || []).filter(thing => String(thing.t).startsWith('ds-'))
  if (ds.length) return ds.map(thing => thing.t === 'ds-changed' ? t('dsChanged', thing.name, thing.theme) : thing.t === 'ds-added' ? t('dsAdded', thing.name)
    : thing.t === 'ds-deleted' ? t('dsDeleted', thing.name) : thing.t === 'ds-renamed' ? t('dsRenamed', thing.name, thing.to)
      : thing.t === 'ds-group-deleted' ? t('dsGroupDeleted', thing.name) : thing.t === 'ds-readme' ? t('dsReadme') : t('dsMore', thing.n)).join(', ')
  const parts = (summary.things || []).map(thing => {
    if (thing.t === 'page') return t('changedPage')
    if (thing.t === 'title') return t('changedTitle')
    if (thing.t === 'look') return t('changedLook')
    if (thing.t === 'filters') return t('changedFilters')
    if (thing.t === 'source') return thing.name
    if (thing.t === 'sources') return t('changedSources', thing.n)
    return thing.name || t('changedFiles', thing.n)
  })
  return parts.length ? t('versionChanged', parts.join(', ')) : t('versionNoChanges')
}

/** A version row's second line: when it was made, and what it changed (history.py summary). */
function versionNote(t, row) {
  return [row.at ? dateText(row.at, true) : '', versionSummaryText(t, row.summary)].filter(Boolean).join(' · ')
}

function TitleMenu({ ctx, art, v, portRef, onClose, onRename, onDetails, onSource, onExport }) {
  const t = usePluginI18n(ID)
  const exports = useValue($exports)
  const pageEdit = useValue($pageEdit)
  const pageView = useValue($pageView)
  const askButton = useValue($askButton)
  // Rows of their own, not View's: a live page's own versions, a design's hand-off, a sheet's imports.
  const pageHistory = pageView.find(c => c.id === 'history')
  const handOff = pageView.find(c => c.id === 'handoff')
  const importItems = pageView.filter(c => c.id.startsWith('import-'))
  const viewItems = pageView.filter(c => c !== pageHistory && c !== handOff && !importItems.includes(c))
  const pageRow = c => ({ key: c.id, label: c.label, right: c.keys, checked: c.on, disabled: c.disabled, onClick: close(() => postToPage(portRef, 'view-command', { id: c.id })) })
  const [view, setView] = useState('main') // main | versions | edit | view | import | more | move | chat
  const [versionRows, setVersionRows] = useState(null) // history.list's rows, once Versions opens
  const [confirm, setConfirm] = useState(false)
  const [size, setSize] = useState(null)
  const [sampling, setSampling] = useState(false) // the user let this page ask the model (hermes.sample)
  const grants = `/artifacts/${enc(art.id)}/grants`
  useEffect(() => {
    ctx.rest(`/artifacts/${enc(art.id)}`).then(r => setSize(r.size)).catch(() => {})
    ctx.rest(grants).then(r => setSampling(r?.sample === true)).catch(() => {})
  }, [art.id, art.version])
  // Nothing polls while an artifact is open: the list is asked once as the menu opens (its etag: a "same" costs
  // nothing), so "Updated" is the server's, or the edit seen here since (sawEdit), never the time it was opened.
  useEffect(() => { refresh(ctx) }, [])
  useEffect(() => {
    if (view === 'versions') postOp(ctx, art.id, 'history.list', {}).then(r => setVersionRows(r?.versions || [])).catch(() => setVersionRows([]))
  }, [view])
  const updated = shownUpdated(art)
  const date = updated ? dateText(updated, true) : ''
  const close = fn => () => {
    onClose()
    fn()
  }
  const exportItems = exports.length
    ? exports.map(x => ({ ...x, run: () => postToPage(portRef, 'export', { id: x.id }) }))
    : art.type === 'page'
      // the page's own document, standalone (export=1: without the host's bridge and line map)
      ? [{ id: 'html', label: 'HTML', run: async () => { const r = await ctx.rest(`/artifacts/${enc(art.id)}/html?v=${v}&export=1`).catch(() => null); if (r?.html) saveFile(`${art.title}.html`, r.html, 'text/html'); else toast(t('exportFailed'), 'error') } },
          { id: 'md', label: 'Markdown', run: () => savePageMarkdown(portRef, art.title) },
          { id: 'pdf', label: t('exportPdf'), run: () => savePagePdf(ctx, portRef, art.title) }]
      : []
  // Undo and Redo change the latest, which an older version still loading leaves on screen.
  const editItems = editMenuCommands($shown.get() === null ? pageEdit : pageEdit.filter(command => command === 'find')).map(c => ({ key: c.command, icon: c.icon, label: t(c.command), right: c.keys,
    onClick: close(() => postToPage(portRef, 'edit', { command: c.command })) }))
  if (view === 'view') return jsx(PopMenu, { onClose, items: [{ icon: 'back', label: t('viewMenu'), onClick: () => setView('main') }, { sep: true },
    ...viewItems.map(pageRow)] })
  if (view === 'import') return jsx(PopMenu, { onClose, items: [{ icon: 'back', label: t('importMenu'), onClick: () => setView('main') }, { sep: true }, ...importItems.map(pageRow)] })
  if (view === 'versions') {
    // Newest first, with when each was made; the plain numbers until the history comes (or when it can't).
    const rows = versionRows?.length ? versionRows : [...art.versions].reverse().map(n => ({ n }))
    return jsx(PopMenu, {
      onClose,
      width: 360, // the longest summary (versionKept) with its date
      items: [
        { icon: 'back', label: t('versions'), onClick: () => setView('main') },
        { sep: true },
        // "latest" beside the number, not at the row's end: the summary under it keeps the row's whole width
        ...rows.map(r => ({ key: `v${r.n}`, sub2: versionNote(t, r), checked: r.n === v,
          label: r.n === art.version ? jsxs('span', { children: [`v${r.n}`, jsx('span', { style: { marginLeft: 8, fontSize: 12, color: C.text3 }, children: t('latest') })] }) : `v${r.n}`,
          onClick: close(() => $shown.set(r.n === art.version ? null : r.n)) }))
      ]
    })
  }
  if (view === 'edit') return jsx(PopMenu, { onClose, items: [{ icon: 'back', label: t('editMenu'), onClick: () => setView('main') }, { sep: true }, ...editItems] })
  if (view === 'more') return jsx(PopMenu, { onClose, items: [{ icon: 'back', label: t('moreMenu'), onClick: () => setView('main') }, { sep: true },
    { icon: 'reload', label: t('reload'), onClick: close(() => reloadShown(ctx, art.id)) },
    { icon: 'keyboard', label: t('shortcuts'), right: 'Ctrl+/', onClick: close(() => $shortcutsOpen.set(true)) },
    ...(art.type === 'page' ? [
      { icon: 'copy', label: t('copyMarkdown'), onClick: close(() => copyPageMarkdown(portRef)) },
      { icon: 'sparkle', label: t('askButton'), checked: askButton, onClick: close(() => { $askButton.set(!askButton); ctx.storage.set('askButton', !askButton) }) }
    ] : []),
    { icon: 'code', label: t('viewSource'), onClick: close(onSource) },
    { icon: 'data', label: t('storage'), right: fmtSize(size), disabled: true },
    ...(sampling ? [{ icon: 'close', label: t('sampleRevoke'), onClick: close(() => ctx.rest(grants, { method: 'POST', body: { sample: false } }).catch(e => toast(errText(e), 'error'))) }] : [])] })
  if (view === 'move') return jsx(MoveMenu, { ctx, art, onClose, onBack: () => setView('main') })
  // A chat's outputs: the other artifacts this chat made, one click away.
  const siblings = art.session ? $list.get().filter(a => a.session === art.session && a.id !== art.id) : []
  if (view === 'chat') return jsx(PopMenu, { onClose, items: [{ icon: 'back', label: t('chatArtifacts'), onClick: () => setView('main') }, { sep: true },
    ...siblings.map(a => ({ key: `sib-${a.id}`, icon: TYPE_ICON[a.type] || 'page', label: a.title, onClick: close(() => openHere(ctx, a.id)) }))] })
  return jsx(PopMenu, {
    onClose,
    items: [
      { header: t('menuBy', t(`type_${art.type}`) || art.type), sub: date ? t('updatedOn', date) : '' },
      { sep: true },
      {
        icon: 'pin',
        label: art.pinned ? t('unpin') : t('pin'),
        onClick: close(async () => {
          await ctx.rest(`/artifacts/${enc(art.id)}/meta`, { method: 'POST', body: { pinned: !art.pinned } }).catch(() => {})
          refresh(ctx)
        })
      },
      // the name is in Edit details too; a design system has only its name to change here
      ...(art.type === 'design-system'
        ? [{ icon: 'palette', label: $dsDefault.get() === art.id ? t('dsUnset') : t('dsMake'),
             onClick: close(() => setDefaultDs(ctx, art, $dsDefault.get() !== art.id)) },
            { icon: 'pencil', label: t('rename'), onClick: close(onRename) }]
        : [{ icon: 'pencil', label: t('editDetails'), onClick: close(onDetails) }]),
      { icon: 'copy', label: t('duplicate'), onClick: close(async () => { const r = await duplicateArt(ctx, art); if (r) openHere(ctx, r.id) }) },
      { icon: 'link', label: t('copyLink'), onClick: close(() => copyText(artifactLink(art.id))) },
      { icon: 'folder', label: t('moveTo'), sub: true, onClick: () => setView('move') },
      // Open chat: not where its chat is already on screen (the pane beside it, or over it)
      ...($chat.get() === 'split' && art.session && onChatRoute(art.session) ? []
        : [{ icon: 'comment', label: t('openChat'), onClick: close(async () => { try { const c = await ensureChat(art); await host.openSession(c.stored) } catch (e) { toast(errText(e), 'error') } }) }]),
      ...(siblings.length ? [{ icon: 'grid', label: t('chatArtifacts'), sub: true, onClick: () => setView('chat') }] : []),
      { sep: true },
      ...(editItems.length ? [{ icon: 'pencil', label: t('editMenu'), sub: true, onClick: () => setView('edit') }] : []),
      ...(viewItems.length ? [{ icon: 'search', label: t('viewMenu'), sub: true, onClick: () => setView('view') }] : []),
      // A doc, sheet or board keeps its edits outside its versions, in its own History: a version shown or put back
      // here would not be what it holds.
      ...(pageHistory ? [{ ...pageRow(pageHistory), icon: 'history', label: t('pageHistory') }] : []),
      // The page's own history (a dashboard's too) does all this list can, or this list: never both.
      ...(LIVE_TYPES.has(art.type) || pageHistory ? [] : [{ icon: 'history', label: t('versions'), right: `v${v}`, sub: true, onClick: () => setView('versions') }]),
      ...(importItems.length ? [{ icon: 'upload', label: t('importMenu'), sub: true, onClick: () => setView('import') }] : []),
      { icon: 'download', label: t('exportMenu'), disabled: !exportItems.length, onClick: close(() => onExport(exportItems)) },
      ...(handOff ? [{ ...pageRow(handOff), icon: 'code' }] : []),
      { icon: 'more', label: t('moreMenu'), sub: true, onClick: () => setView('more') },
      { sep: true },
      {
        icon: 'trash',
        label: confirm ? t('delConfirm') : t('delete'),
        sub2: confirm ? t('delConfirmSub') : '',
        danger: true,
        onClick: async () => {
          if (!confirm) return setConfirm(true)
          onClose()
          if (!(await deleteArtifact(ctx, art))) return // still there: it stays open
          closeDock()
          closeArtifact()
          if (routeArtifact()) host.navigate(PAGE) // its own route would reopen it: the gallery
          refresh(ctx)
        }
      }
    ]
  })
}

function TitleButton({ ctx, art, v, portRef, docked }) {
  const [open, setOpen] = useState(false)
  const [renaming, setRenaming] = useState(false)
  const [viewingSource, setViewingSource] = useState(false)
  const [exportItems, setExportItems] = useState(null) // the Export dialog's entries while it is open
  const [editingDetails, setEditingDetails] = useState(false)
  const [name, setName] = useState(art.title)
  const [h, hp] = useHover()
  const over = charsOver(name, META_CHARS)
  const renameEnded = useRef(false) // Enter or Esc closed the field: the blur that follows saves nothing more
  const rename = async () => {
    if (renameEnded.current || over) return // too long: the field stays open with it
    renameEnded.current = true
    setRenaming(false)
    const title = name.trim()
    if (!title || title === art.title) return
    try {
      await ctx.rest(`/artifacts/${enc(art.id)}/meta`, { method: 'POST', body: { title } })
      dropHtml(art.id) // its document carries the title
      refresh(ctx)
    } catch (e) {
      toast(errText(e), 'error')
    }
  }
  if (renaming)
    return jsxs('div', { style: { position: 'relative', display: 'flex', flex: '0 1 260px', minWidth: 0 }, children: [jsx('input', {
      autoFocus: true,
      value: name,
      onChange: e => setName(e.target.value),
      onBlur: rename,
      onKeyDown: e => {
        if (e.key === 'Escape') { renameEnded.current = true; setRenaming(false) }
        if (e.key === 'Enter' && name.trim()) rename()
      },
      'aria-label': T('rename'),
      className: INPUT,
      style: { ...font, boxSizing: 'border-box', height: 30, width: '100%', minWidth: 0, padding: '0 10px', borderWidth: 1, borderStyle: 'solid', color: C.fg, fontSize: 14 }
    }), jsx(TooLong, { over, style: { position: 'absolute', top: '100%', left: 0, zIndex: 40, marginTop: 4, padding: '4px 10px', whiteSpace: 'nowrap', border: `1px solid ${C.line}`, borderRadius: C.rMd, background: C.pop, boxShadow: C.shadowPop } })] })
  // It gives way to the header's buttons: the title is cut with an ellipsis, its version and chevron stay.
  return jsxs('div', {
    style: { position: 'relative', display: 'flex', flex: '0 1 auto', minWidth: 0 },
    children: [
      jsxs('button', {
        type: 'button',
        onClick: () => setOpen(!open),
        ...hp,
        'aria-haspopup': 'menu',
        'aria-expanded': open,
        title: art.title,
        className: TEXT_BTN,
        style: { ...font, display: 'flex', alignItems: 'center', gap: 6, minWidth: 0, maxWidth: docked ? 260 : 520, height: 24, padding: '0 8px', border: `1px solid ${open ? C.line : 'transparent'}`, cursor: 'pointer', color: C.fg, background: open || h ? C.hover : 'transparent', fontSize: 14 },
        children: [
          jsx('span', { style: { minWidth: 0, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }, children: art.title }),
          v !== art.version ? jsx('span', { style: { flexShrink: 0, fontSize: 12, color: C.text3 }, children: `v${v}` }) : null,
          jsx(Icon, { name: 'chevron', size: 14 })
        ]
      }),
      open
        ? jsx(TitleMenu, {
            ctx,
            art,
            v,
            portRef,
            onClose: () => setOpen(false),
            onRename: () => {
              setName(art.title)
              renameEnded.current = false
              setRenaming(true)
            },
            onDetails: () => setEditingDetails(true),
            onSource: () => setViewingSource(true),
            onExport: setExportItems
          })
        : null,
      viewingSource ? jsx(SourceDialog, { ctx, art, v, onClose: () => setViewingSource(false) }) : null,
      exportItems ? jsx(ExportDialog, { ctx, items: exportItems, onClose: () => setExportItems(null) }) : null,
      editingDetails ? jsx(RenameDialog, { ctx, art, details: true, onClose: () => setEditingDetails(false) }) : null
    ]
  })
}

/** The chat layouts as one switch, in the header's own buttons: `beside` ({icon, label, onClick}: the chat
 *  with the artifact beside it) and Pop out chat (pressed while the chat floats over the artifact). Beside
 *  the chat only Pop out chat: the chat is already there. */
function ChatSwitch({ t, beside = null, popup, onPopup, iconOnly = false }) {
  const pop = jsx(IconButton, { icon: 'popout', title: t('popOut'), active: popup, pressed: popup, data: { [POPOUT_CONTROL]: '' }, onClick: onPopup, small: true })
  return jsxs('div', {
    role: 'group',
    'aria-label': t('chatModes'),
    // The same corners as the icon buttons in it (Hermes' 4px).
    className: 'rounded-[4px]',
    style: { display: 'flex', alignItems: 'center', background: beside ? C.hover : 'transparent' },
    children: [beside ? jsx(IconButton, { icon: beside.icon, label: iconOnly ? null : beside.label, title: beside.label, onClick: beside.onClick, small: true }) : null, pop]
  })
}

/** Hermes' redesigned look draws its window controls over the window's top right corner: a header that lies under
 *  them leaves them room, as Hermes' own panel headers do (--window-controls-right). The classic look puts them in a
 *  titlebar band above the panes. Looked at again when the window's size or look changes and, by the observer, when
 *  the header comes under the controls or leaves them (a pane beside it opened or closed). */
function useUnderWindowControls(ref) {
  const [under, setUnder] = useState(false)
  useLayoutEffect(() => {
    const element = ref.current, root = document.documentElement
    if (!element) return undefined
    let watch = null
    const look = () => {
      watch?.disconnect()
      if (root.dataset.shell !== 'portal' || !root.hasAttribute('data-window-controls-end')) return setUnder(false)
      const probe = element.appendChild(document.createElement('i')) // the controls' size in px, from Hermes' rem
      probe.style.cssText = 'position:absolute;visibility:hidden;width:var(--window-controls-right,0px);height:calc(var(--portal-workspace-inset-top,0px) + 1px + var(--portal-chat-bar-height,0px))'
      const left = window.innerWidth - probe.offsetWidth + 1, bottom = probe.offsetHeight - 1 // a header that only touches them is not under them
      probe.remove()
      const box = element.getBoundingClientRect()
      setUnder(box.right > left && box.top < bottom)
      watch = new IntersectionObserver(entries => setUnder(entries[entries.length - 1].isIntersecting),
        { rootMargin: `0px 0px ${bottom - window.innerHeight}px ${-left}px` })
      watch.observe(element)
    }
    look()
    const offResize = listen(CTX, window, 'resize', look)
    const lookChange = new MutationObserver(look)
    lookChange.observe(root, { attributes: true, attributeFilter: ['data-shell', 'data-window-controls-end'] })
    return () => { watch?.disconnect(); offResize(); lookChange.disconnect() }
  }, [])
  return under
}

function Header({ ctx, art, v, portRef, docked, newer }) {
  const t = usePluginI18n(ID)
  const chat = useValue($chat)
  const picking = useValue($picking)
  const panel = useValue($panelShown)
  const comments = useValue($comments)
  const pinsHidden = useValue($pinsHidden)
  const pageComments = useValue($pageComments) || ownCommentTypes.has(art.type)
  const [cmenu, setCmenu] = useState(false)
  const expanded = useValue($dockPos) === 'center'
  const dockFloat = useValue($dockFloat)
  const open = comments.filter(c => !c.parent && !c.resolved).length
  // A narrow header (a narrow window, the pane beside a chat) shows its labelled buttons as icons (their
  // tooltips keep the words), so the title keeps room.
  const row = useRef(null)
  const w = useWidth(row)
  const iconOnly = w > 0 && w < HEADER_ICONS
  // With comments, the button (with its count) opens and closes their list (R4-7); picking is in its menu and on C.
  // Without any it picks, but where the list cannot dock (panelMode) it opens the list, the whole stage, where
  // Comment starts picking: from here it would show nothing but the page.
  const narrow = w > 0 && panelMode(w, false).full
  const lists = narrow || comments.length > 0
  const endPadding = useUnderWindowControls(row) ? 'max(10px, var(--window-controls-right, 0px))' : '10px'
  return jsxs('div', {
    ref: row,
    style: { display: 'flex', alignItems: 'center', gap: 4, height: 48, flexShrink: 0, padding: `0 ${endPadding} 0 10px`, borderBottom: `1px solid ${C.line}` },
    children: [
      // While an element is being picked, the title's place says so (PickHint): the frame keeps its size.
      picking ? jsx(PickHint, {}) : jsx(TitleButton, { ctx, art, v, portRef, docked }, art.id),
      // At least 8 px (with the gaps) between the title and the buttons. A newer version waiting for the end of an
      // edit is said there: a band would move the page under the person's hands.
      jsx('div', { role: 'status', title: newer ? t('newerWaits') : undefined,
        style: { flex: picking ? '0 0 4px' : '1 0 0', minWidth: 0, fontSize: 12, color: C.text2, textAlign: 'right', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' },
        children: newer && !picking ? t('newerWaits') : null }),
      // Every layout and type the same order: the artifact's own controls, then the chat's (Chat or Show chat or
      // expand, then Pop out chat), then the x last.
      pageComments ? null : jsxs('div', {
        style: { position: 'relative', display: 'flex', alignItems: 'center', flexShrink: 0 },
        children: [
          jsx(IconButton, {
            icon: 'comment',
            title: t(lists ? 'comments' : 'comment'),
            tip: lists ? null : t('commentTip'),
            count: open,
            small: true,
            active: lists ? panel : picking,
            pressed: panel,
            armed: lists ? undefined : picking, // pressed until a pick, Esc or Cancel
            onClick: () => {
              shelveDraft()
              if (!lists) return $picking.set(!picking)
              if (!panel) return openPanel()
              $panelHere.set(false)
              if (!narrow) $panel.set(false) // docked, it shows as long as it is open
            }
          }),
          jsx(IconButton, { icon: 'chevron', title: t('moreComment'), active: cmenu, onClick: () => setCmenu(!cmenu), small: true }),
          cmenu
            ? jsx(PopMenu, {
                align: 'right',
                width: 230,
                onClose: () => setCmenu(false),
                items: [
                  { icon: 'comment', label: t('comment'), onClick: () => (setCmenu(false), shelveDraft(), $picking.set(true)) },
                  { icon: 'list', label: t('showComments'), right: open ? String(open) : '', checked: panel, onClick: () => (setCmenu(false), panel ? ($panel.set(false), $panelHere.set(false)) : openPanel()) },
                  { icon: pinsHidden ? 'eye' : 'eyeClosed', label: pinsHidden ? t('showPins') : t('hidePins'), onClick: () => (setCmenu(false), $pinsHidden.set(!pinsHidden)) }
                ]
              })
            : null
        ]
      }),
      // The full page: Chat (its chat with the artifact beside it) | Pop out chat, as one switch. Expanded over its
      // chat: "Show chat" where ⤢ was, switched with Pop out chat (the chat floating over the tile).
      // Beside the chat: ⤢ (the tile alone over the chat), then Pop out chat (that layout).
      jsxs('div', {
        style: { display: 'flex', alignItems: 'center', gap: 4, flexShrink: 0, marginLeft: 6 },
        children: !docked
          ? jsx(ChatSwitch, { t, beside: { icon: chat === 'float' ? 'collapse' : 'sparkle', label: t('chat'), onClick: () => pageDocked(ctx, art) },
              popup: chat === 'float', onPopup: () => pagePopup(), iconOnly })
          : expanded
            ? jsx(ChatSwitch, { t, beside: { icon: 'collapse', label: t('showChat'), onClick: () => chatDocked(ctx) }, popup: dockFloat, onPopup: () => chatPopup(ctx), iconOnly })
            : [jsx(IconButton, { icon: 'expand', title: t('expand'), onClick: () => expandDock(ctx), small: true }, 'x'), jsx(ChatSwitch, { t, popup: false, onPopup: () => chatPopup(ctx) }, 's')]
      }),
      // ✕ beside or over a chat: the chat alone, remembered as the person's close there. On the full page:
      // the gallery (an artifact's own route would reopen it).
      jsx(IconButton, { icon: 'close', title: t('close'), onClick: docked ? () => closeBeside(art) : () => closeOnPage(), small: true })
    ]
  })
}

const HEADER_ICONS = 560 // a header narrower than this shows its labelled buttons as icons

const PIN = 26 // the new comment's pin
const COMMENT_W = 320 // its box
const COMMENT_CHARS = 4000 // the most the server takes in a comment (store.COMMENT_MAX)
const TEXT_MAX_H = 160 // a comment's text box grows up to this, then scrolls
const PIN_GAP = 6 // between the element and its pin (bridge.js PIN_GAP)
const PIN_EDGE = 4 // the least room between the pin and the stage's edge (bridge.js PIN_EDGE)
const PIN_MIN = 16 // the smallest pin, its letter still read (bridge.js PIN_MIN)
/** The pin's size inside a part h px tall (a sheet's row): 2 px off its top and bottom, PIN_MIN to PIN (bridge.js pinSize). */
const pinSize = h => Math.max(PIN_MIN, Math.min(PIN, Math.floor(h) - 4))
/** Where the new comment's pin goes for the element clicked, so it never covers the element's words or a
 *  neighbour's. Tried in turn, each only where it fits the stage and the bridge found it free (fr, fl, fw,
 *  fa, fb: no other element's words, picture or control under it): right of the box, then left of it,
 *  centred on its first line; right after that line's words (lr; a narrow table cell; first where the line ends
 *  over two pins short of the box); above, then below
 *  the box's right end; never on the page's own controls (kp). Only when none is free (or the element fills the
 *  stage) it goes over the element, in its top right corner. A part of a grid whose page keeps pins inside its
 *  parts (px: a sheet's cell, where beside it is a neighbour) has it there, wholly inside it (pinSize). s: its
 *  size. ok(x, y): whether a spot may be taken, besides these (placeCommentBox: one its box keeps off the part
 *  by); the last resorts take none of it. Pure. */
function pinSpot(rect, bw, bh, ok = () => true) {
  const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v))
  const fitsX = x => x >= PIN_EDGE && x + PIN <= bw - PIN_EDGE
  const fitsY = y => y >= PIN_EDGE && y + PIN <= bh - PIN_EDGE
  // on the page's own controls or within PIN_EDGE of them (V6h: an edge pin 2 px under a design's pill)
  const onCtl = (x, sy) => (rect.kp || []).find(([l, t, r, b]) => x < r + PIN_EDGE && l - PIN_EDGE < x + PIN && sy < b + PIN_EDGE && t - PIN_EDGE < sy + PIN)
  // A point (a film's picture clicked, a part out of sight at the stage's edge: pt): the pin on it; on or by the
  // page's own controls, the nearest spot PIN_EDGE past them (along the stage's edge for an edge pin).
  if (rect.pt) {
    const x = clamp(rect.x + rect.w / 2 - PIN / 2, PIN_EDGE, bw - PIN - PIN_EDGE), y = clamp(rect.y + rect.h / 2 - PIN / 2, PIN_EDGE, bh - PIN - PIN_EDGE)
    if (!onCtl(x, y)) return { x, y, s: PIN }
    const past = []
    for (const k of rect.kp) past.push([x, Math.ceil(k[3] + PIN_EDGE)], [x, Math.floor(k[1] - PIN_EDGE - PIN)], [Math.ceil(k[2] + PIN_EDGE), y], [Math.floor(k[0] - PIN_EDGE - PIN), y])
    const ok = past.filter(([px, py]) => fitsX(px) && fitsY(py) && !onCtl(px, py))
      .sort((a, b) => Math.hypot(a[0] - x, a[1] - y) - Math.hypot(b[0] - x, b[1] - y))
    return ok.length ? { x: ok[0][0], y: ok[0][1], s: PIN } : { x, y, s: PIN }
  }
  const ly = Number.isFinite(rect.ly) ? rect.ly : rect.y
  const lh = Number.isFinite(rect.lh) && rect.lh > 0 ? rect.lh : Math.min(rect.h, 24)
  const y = clamp(ly + lh / 2 - PIN / 2, PIN_EDGE, bh - PIN - PIN_EDGE)
  if (Number.isFinite(rect.px)) { // wholly in its part, never taller than it (V6f: a 26 px pin in a 24 px row)
    const s = pinSize(rect.h)
    return { x: clamp(rect.px, PIN_EDGE, bw - s - PIN_EDGE), y: clamp(rect.y + (rect.h - s) / 2, PIN_EDGE, bh - s - PIN_EDGE), s }
  }
  // above and below its right end, slid into the stage while still over the part in sight (V6g: a design's strip
  // cut by the window's edge put its pin on the name)
  const end = clamp(rect.x + rect.w - PIN, Math.max(PIN_EDGE, rect.x), bw - PIN - PIN_EDGE)
  const after = Number.isFinite(rect.lr) ? [[rect.fw === true, rect.lr + PIN_GAP, y]] : []
  // A line ending far short of its box (a slide's title in a full-width block: V6d, the pin 560 px from the
  // words): the pin after its words first.
  const short = after.length && rect.x + rect.w - rect.lr > 2 * PIN
  const spots = [
    ...(short ? after : []),
    [rect.fr, rect.x + rect.w + PIN_GAP, y],
    [rect.fl, rect.x - PIN_GAP - PIN, y],
    ...(short ? [] : after),
    [rect.fa === true, end, rect.y - PIN_GAP - PIN],
    [rect.fb === true, end, rect.y + rect.h + PIN_GAP]
  ]
  // never on the page's own controls (rect.kp: a design's other name strips; V6f, a pin there was not drawn at all)
  for (const [free, x, sy] of spots) if (free !== false && fitsX(x) && fitsY(sy) && !onCtl(x, sy) && ok(x, sy)) return { x, y: sy, s: PIN }
  // None of those: the part's other ends and its corners outside it, over none of the page's other content (kc:
  // words, pictures, controls) (V6h: a design's Group pinned on the landing page's "Order ahead", a tiny artboard
  // covered whole by its pin).
  const E = [rect.x, rect.y, rect.x + rect.w, rect.y + rect.h]
  const others = (rect.kc || []).filter(k => !(k[0] >= E[0] - 0.5 && k[2] <= E[2] + 0.5 && k[1] >= E[1] - 0.5 && k[3] <= E[3] + 0.5))
  const onInk = (x, sy, m = 0) => others.some(([l, t, r, b]) => x < r + m && l - m < x + PIN && sy < b + m && t - m < sy + PIN)
  const R = E[2] + PIN_GAP, L = E[0] - PIN_GAP - PIN, A = E[1] - PIN_GAP - PIN, U = E[3] + PIN_GAP
  for (const [x, sy] of [[rect.x, A], [rect.x, U], [R, A], [L, A], [R, U], [L, U]]) if (fitsX(x) && fitsY(sy) && !onCtl(x, sy) && !onInk(x, sy) && ok(x, sy)) return { x, y: sy, s: PIN }
  // then along its top and bottom from its right end in, every half pin, PIN_EDGE off the page's content (a board's
  // connector between two shapes: V6m, its pin past the arrowhead on the shape it points at)
  for (let x = Math.floor(E[2] - PIN); x >= E[0] && rect.w >= 3 * PIN; x -= PIN / 2) {
    for (const sy of [A, U]) if (fitsX(x) && fitsY(sy) && !onCtl(x, sy) && !onInk(x, sy, PIN_EDGE) && ok(x, sy)) return { x, y: sy, s: PIN }
  }
  // A part under two pins wide or tall is never covered by its pin: beside it on another part's words before that.
  const small = rect.w < 2 * PIN || rect.h < 2 * PIN
  if (small) {
    for (const [x, sy] of [[R, y], [L, y], [end, A], [end, U]]) if (fitsX(x) && fitsY(sy) && !onCtl(x, sy) && ok(x, sy)) return { x, y: sy, s: PIN }
  }
  // Over the part, in its top right corner (not a small one's: V6j, a swatch between the stage's edge and its value
  // field had its pin over it), unless that is on the page's controls (V6i B3: a nav item between two others: the
  // pin there was on a neighbour, and not drawn at all): then the nearest spot by the part off them, off the part
  // and the page's other content first, every 4 px out to 3 pins (whole px off the part); a pin always.
  const corner = [clamp(rect.x + rect.w - PIN - PIN_EDGE, PIN_EDGE, bw - PIN - PIN_EDGE), clamp(rect.y + PIN_EDGE, PIN_EDGE, bh - PIN - PIN_EDGE)]
  if (!small && !onCtl(corner[0], corner[1]) && ok(corner[0], corner[1])) return { x: corner[0], y: corner[1], s: PIN }
  const xs = [], ys = []
  for (let x = Math.floor(E[0] - 3 * PIN); x <= E[2] + 3 * PIN - PIN; x += 4) xs.push(x)
  for (let sy = Math.floor(E[1] - 3 * PIN); sy <= E[3] + 3 * PIN - PIN; sy += 4) ys.push(sy)
  xs.push(Math.floor(E[0] - PIN), Math.ceil(E[2])); ys.push(Math.floor(E[1] - PIN), Math.ceil(E[3]))
  for (const k of rect.kp || []) { xs.push(Math.ceil(k[2] + PIN_EDGE), Math.floor(k[0] - PIN_EDGE - PIN)); ys.push(Math.ceil(k[3] + PIN_EDGE), Math.floor(k[1] - PIN_EDGE - PIN)) }
  let top = null
  for (const x of xs) {
    if (x < E[0] - 3 * PIN || x > E[2] + 2 * PIN) continue
    for (const sy of ys) {
      if (sy < E[1] - 3 * PIN || sy > E[3] + 2 * PIN) continue
      if (!fitsX(x) || !fitsY(sy) || onCtl(x, sy)) continue
      const inside = x >= E[0] && x + PIN <= E[2] && sy >= E[1] && sy + PIN <= E[3]
      const over = x < E[2] && E[0] < x + PIN && sy < E[3] && E[1] < sy + PIN
      const d = Math.hypot(Math.max(0, E[0] - x - PIN, x - E[2]), Math.max(0, E[1] - sy - PIN, sy - E[3])) + Math.hypot(x - corner[0], sy - corner[1]) / 1000
      const key = [small && over ? 2 : inside || onInk(x, sy) ? 1 : 0, d]
      if (!top || key[0] < top.key[0] || (key[0] === top.key[0] && key[1] < top.key[1])) top = { x, y: sy, key }
    }
  }
  return top ? { x: top.x, y: top.y, s: PIN } : { x: corner[0], y: corner[1], s: PIN }
}

const KC_MAX = 160 // the page's content boxes a pick brings (bridge.js KC_MAX)
const KEEP_MAX = 48 // and of its own controls (bridge.js KEEP_MAX)
const BOX_M = 8 // the least room between the new comment's box and the stage's edge
const BOX_GAP = 8 // between the box and its pin, and the part picked
const BOX_NEAR = 24 // the farthest the box is from its pin (up to 2 px more to be just past the part picked)
const BOX_MIN_H = 128 // the least height the box is cut to in a stage too small for it: its text field one line, its buttons shown
const TEXT_MIN_H = 37 // the new comment's text field, one line, in a box cut (it scrolls)
const BOX_SIDES = ['right', 'left', 'below', 'above'] // the box's sides of its pin, the first that fits first
/** Where the new comment's pin and box go in the stage (bw x bh), for the element clicked (`rect`: x, y, w, h in
 *  stage px, its first line and free sides: pickedRect) and the box's height `h`. The pin: pinSpot. The box is a
 *  popover beside its pin, as a design tool's comment: BOX_GAP from it (up to BOX_NEAR where the part picked asks
 *  for more room), level with it, on the first of BOX_SIDES (`side`, the one it had while its draft is open, first)
 *  that is wholly inside the stage (BOX_M) and BOX_GAP off the part picked; with none off the part (one that fills
 *  the stage: a slide, an artboard, a chart), the first inside the stage, over the part but never over the pin. Its
 *  full height (h) while the stage has room for it; cut (it scrolls) only in a stage too small, down to BOX_MIN_H.
 *  It may cover the page's content and controls while it is open: a press outside closes it (CommentPopover). In
 *  whole px, rounded away from the pin and the part. box.maxH is always set: the most it may be; box.side: where it
 *  went. Pure: tested without a DOM. */
function placeCommentBox(rect, bw, bh, h, side = null) {
  const pin = pinSpot(rect, bw, bh), box = boxSpot(rect, pin, bw, bh, h, side)
  // A pin where no box by it keeps off the part (V6m: a design's block, its pin at its left, the stage's edge there):
  // the first of its other spots whose box does, else this one.
  const E = [rect.x, rect.y, rect.x + rect.w, rect.y + rect.h]
  const covers = b => { const hh = Math.min(h, b.maxH); return Math.max(E[0] - b.x - COMMENT_W, b.x - E[2], E[1] - b.y - hh, b.y - E[3]) < BOX_GAP - 1e-6 }
  if (!covers(box) || rect.pt) return { pin, box }
  const pin2 = pinSpot(rect, bw, bh, (x, y) => !covers(boxSpot(rect, { x, y, s: PIN }, bw, bh, h, side)))
  const box2 = boxSpot(rect, pin2, bw, bh, h, side)
  return covers(box2) ? { pin, box } : { pin: pin2, box: box2 }
}
function boxSpot(rect, pin, bw, bh, h, side) {
  const M = BOX_M, W = COMMENT_W
  const P = [pin.x, pin.y, pin.x + pin.s, pin.y + pin.s], E = [rect.x, rect.y, rect.x + rect.w, rect.y + rect.h]
  // apart: the room between two boxes (on the axis they are apart on); dist: how far they are
  const apart = (a, b) => Math.max(b[0] - a[2], a[0] - b[2], b[1] - a[3], a[1] - b[3])
  const dist = (a, b) => Math.hypot(Math.max(0, b[0] - a[2], a[0] - b[2]), Math.max(0, b[1] - a[3], a[1] - b[3]))
  const up = v => Math.ceil(v - 1e-6), down = v => Math.floor(v + 1e-6)
  const slide = (v, lo, hi) => Math.round(Math.max(lo, Math.min(hi, v)))
  // On each side in turn: level with the pin's top (or left), slid into the stage, else shifted along it just past
  // the part, either way (a pin by the part's edge; side "left+"): a side before the next one (V6m: "above" taken
  // where "right+" fitted, by a doc's bottom block). The one it had first.
  const ways = BOX_SIDES.flatMap(s => [false, true].map(shift => [s, shift]))
  const had = ways.findIndex(([s, shift]) => s + (shift ? '+' : '') === side)
  if (had > 0) ways.unshift(...ways.splice(had, 1))
  const find = (hh, part) => {
    for (const [s, shift] of ways) {
      const across = s === 'right' || s === 'left'
      // BOX_GAP off the pin, a little farther, or just past the part picked
      const past = s === 'right' ? up(E[2] + BOX_GAP) : s === 'left' ? down(E[0] - BOX_GAP - W) : s === 'below' ? up(E[3] + BOX_GAP) : down(E[1] - BOX_GAP - hh)
      for (const g of [BOX_GAP, BOX_GAP + 4, BOX_GAP + 8, BOX_GAP + 12, BOX_NEAR, null]) {
        const fixed = g === null ? past : s === 'right' ? up(P[2] + g) : s === 'left' ? down(P[0] - g - W) : s === 'below' ? up(P[3] + g) : down(P[1] - g - hh)
        const along = !shift ? [across ? P[1] : P[0]] : across ? [up(E[3] + BOX_GAP), down(E[1] - BOX_GAP - hh)] : [up(E[2] + BOX_GAP), down(E[0] - BOX_GAP - W)]
        for (const v of along) {
          const [x, y] = across ? [fixed, slide(v, M, bh - M - hh)] : [slide(v, M, bw - M - W), fixed], a = [x, y, x + W, y + hh]
          if (x < M || x + W > bw - M || y < M || y + hh > bh - M || apart(a, P) < BOX_GAP - 1e-6 || dist(a, P) > BOX_NEAR + 2) continue // + 2: just past a part whose edge is in fractions, in whole px
          if (part && apart(a, E) < BOX_GAP - 1e-6) continue
          return { x, y, side: s + (shift ? '+' : '') }
        }
      }
    }
    return null
  }
  const full = Math.min(h, bh - 2 * M)
  for (let hh = full; ; hh = Math.max(BOX_MIN_H, hh - 16)) {
    const b = find(hh, true) || find(hh, false)
    if (b) return { ...b, maxH: hh < h ? hh : bh - 2 * M }
    if (hh <= BOX_MIN_H) break
  }
  return { x: M, y: M, maxH: bh - 2 * M, side: null } // a stage narrower than the box: its corner
}

/** The viewer's row (the stage and the comments list beside it), the stage, a shown frame's box in it and the
 *  frame: each narrows with the row (min-width 0), so nothing beside the stage pushes the page under it. */
const VIEW_ROW = { position: 'relative', display: 'flex', flex: 1, minHeight: 0 }
const VIEW_FILL = { position: 'relative', flex: 1, minWidth: 0, display: 'flex' }
const FRAME_FIT = { flex: 1, minWidth: 0, height: '100%', border: 0 }
const PANEL_W = 340
const PANEL_FLOATS = 900 // a row narrower than this keeps the stage's whole width: the list floats over it
const STAGE_MIN = 360 // the narrowest width the type pages are laid out and tested for (test_type_pages_browser)
/** The comments list in a viewer row w px wide (here: the person opened it in this view). Docked beside the
 *  stage from PANEL_FLOATS: the stage, and the page in it, narrow by PANEL_W, so no part of the page is under
 *  it. Narrower it never opens by itself (off until `here`): it floats over the page's right (float), which
 *  keeps its width, or, where that leaves under STAGE_MIN beside it (the pane beside a chat, a small window),
 *  is the WHOLE stage, opaque (full; cover = w), with Back to the artifact. While an element is being picked it steps aside (hidden);
 *  the new comment's form is then in it (commentDocks). Pure. */
function panelMode(w, picking, here = true) {
  const full = w < PANEL_W + STAGE_MIN, float = !full && w < PANEL_FLOATS, over = full || float
  return { full, float, off: over && !here, hidden: over && (picking || !here), cover: !over || !here || picking ? 0 : full ? w : PANEL_W + 8 }
}
function panelStyle(mode) {
  const col = { display: mode.hidden ? 'none' : 'flex', flexDirection: 'column', minHeight: 0 }
  if (mode.float) {
    return { ...col, position: 'absolute', top: 48, right: 8, bottom: 8, zIndex: 30, width: PANEL_W, boxSizing: 'border-box', overflow: 'hidden',
      borderRadius: C.rLg, border: `1px solid ${C.line}`, background: C.pop, boxShadow: C.shadowPop }
  }
  return mode.full
    ? { ...col, position: 'absolute', top: 0, right: 0, bottom: 0, left: 0, zIndex: 30, background: C.bg }
    : { ...col, width: PANEL_W, flexShrink: 0, background: C.bg, borderLeft: `1px solid ${C.line}` }
}

/** Whether the new comment's box goes into the comments list: the list floats over the stage (`cover` px of
 *  its right, a narrow view) and the width left of it does not take the box. */
const commentDocks = (bw, cover) => cover > 0 && bw - cover < COMMENT_W + 16
const BAND_MIN = 146 // a band between the page's own bars narrower than this is not kept to
/** The new comment's pin and box in a stage of bw x bh whose right `cover` px the floating comments list
 *  covers: placed in the width left of the list (placeCommentBox), never under it, and between the page's own
 *  bars (rect.vt, rect.vb: a type page's sticky toolbar; pickedRect), never over them. box null: the box is in
 *  the list (commentDocks), or its element is out of sight. pin null: it would lie on the page's own controls
 *  (rect.kp), or the list leaves no room for it; an element behind the list gets its pin at the list's edge, on
 *  its own line. An element out of sight (scrolled or zoomed out of the frame, or out of the band under the
 *  page's bars) has neither: both come back on it when it is back (the draft and its words are kept). side: the
 *  box's side of its pin so far, kept while it fits. rel: where pin and box were by the part at the last move (the
 *  result's rel, null once it was not wholly in sight): the same part moved (a scroll, a pan) at the same size
 *  takes them with it, as placed, while they stay in the band (V6n:
 *  re-placed at each move, a design system's heading's pin went 56 px aside on a vertical scroll). Pure. */
function commentLayout(rect, bw, bh, h, cover = 0, side = null, rel = null) {
  const free = Math.max(0, bw - cover)
  let t0 = Number.isFinite(rect.vt) ? Math.max(0, Math.min(bh, rect.vt)) : 0
  let b0 = Number.isFinite(rect.vb) ? Math.max(t0, Math.min(bh, rect.vb)) : bh
  if (b0 - t0 < BAND_MIN) [t0, b0] = [0, bh]
  // Out of sight by where it is (the bridge's vis false alone is no reason: a board's hover layer over an item
  // picked made it so, V6g, and its pin went on its middle with the box 7 px off it)
  if (rect.x + rect.w <= 0 || rect.x >= bw || rect.y + rect.h <= t0 || rect.y >= b0) return { pin: null, box: null, rel: null }
  const docks = commentDocks(bw, cover)
  const onControls = pin => (rect.kp || []).some(([l, t, r, b]) => pin.x < r && l < pin.x + pin.s && pin.y < b && t < pin.y + pin.s)
  // wholly in sight (a part partly out of it has its box placed by the part seen: not where to keep it)
  const whole = rect.x >= 0 && rect.x + rect.w <= free && rect.y >= t0 && rect.y + rect.h <= b0
  if (whole && rel && rel.w === rect.w && rel.h === rect.h && rel.hh === h && rel.free === free && rel.docks === docks) {
    const pin = { ...rel.pin, x: rect.x + rel.pin.x, y: rect.y + rel.pin.y }
    const box = rel.box && { ...rel.box, x: rect.x + rel.box.x, y: rect.y + rel.box.y }
    const inside = (x, y, w, hh) => x >= 0 && x + w <= free && y >= t0 && y + hh <= b0
    if (inside(pin.x, pin.y, pin.s, pin.s) && (!box || inside(box.x, box.y, COMMENT_W, Math.min(h, box.maxH))) && !onControls(pin)) return { pin, box, rel }
  }
  const inBand = { ...rect, y: rect.y - t0, ...(Number.isFinite(rect.ly) ? { ly: rect.ly - t0 } : {}),
    ...(rect.kp ? { kp: rect.kp.map(([l, t, r, b]) => [l, t - t0, r, b - t0]) } : {}),
    ...(rect.kc ? { kc: rect.kc.map(([l, t, r, b]) => [l, t - t0, r, b - t0]) } : {}) }
  let placed = placeCommentBox(inBand, free, b0 - t0, h, side)
  // the side kept no longer fits by its pin (the part back from out of sight elsewhere): placed afresh
  const apart = ({ pin: p, box: b }) => Math.max(p.x - (b.x + COMMENT_W), b.x - (p.x + p.s), p.y - (b.y + Math.min(h, b.maxH)), b.y - (p.y + p.s)) >= 8
  if (side && !apart(placed)) placed = placeCommentBox(inBand, free, b0 - t0, h, null)
  const pin = { ...placed.pin, y: placed.pin.y + t0 }, box = docks ? null : { ...placed.box, y: placed.box.y + t0 }
  // A pin that would lie on the page's own controls (a canvas's palette over the element after a pan) is not
  // drawn: the page's controls stay on top, as the element under them is.
  if (onControls(pin) || free < PIN + 8) return { pin: null, box, rel: null }
  const at = q => q && { ...q, x: q.x - rect.x, y: q.y - rect.y }
  return { pin, box, rel: whole ? { w: rect.w, h: rect.h, hh: h, free, docks, pin: at(pin), box: at(box) } : null }
}

/** While picking and the shown page has not said its click picks ($pickOn), or none is shown yet (a first load),
 *  a cover over the stage that holds the first click ($pickHeld) for the page (useBridge:
 *  "pick-at"), taken at its press (the page may say so before the release, which then never makes a click there).
 *  Not over a page whose bridge never says so (hello under PICK_ACK) nor one that failed to load. Shown and hidden
 *  as $picking and $pickOn change, in the same task (V6f: a press right after Comment came before React drew the
 *  cover, went to the page, and an artboard not yet told to pick selected instead).
 *  Picking turned on or off: the page has said nothing yet, nothing is held (sync, before the cover is shown). */
function PickHold({ F, stageRef, portRef }) {
  const t = usePluginI18n(ID)
  const ref = useRef(null)
  const held = useValue($pickHeld)
  const shown = useRef(F.shown)
  shown.current = F.shown
  // A press held stays shown (its ring) until a pick comes of it, also once the page says its click picks (V6k:
  // the ring gone ~20-50 ms before the draft came)
  const sync = () => {
    const el = ref.current, s = shown.current
    if (el) el.style.display = $picking.get() && ($pickHeld.get() || (!$pickOn.get() && !(s && (s.err || (s.hello > 0 && s.hello < PICK_ACK))))) ? '' : 'none'
  }
  useLayoutEffect(sync)
  const holdRef = useRef(null)
  useLayoutEffect(() => {
    const offs = [$picking.listen(() => { $pickOn.set(false); dropHeld(); sync() }), $pickOn.listen(sync)]
    // A press on the stage's frame that its page never got: Chromium hit-tests an out-of-process frame just revealed
    // (or not yet drawn) as the frame element of this document, and the page sees nothing (V6i B1: 3 of 24 picks
    // of a deck at 20-90 ms after Comment, the cover gone, nothing held, picking left armed). Held as the cover's.
    const onFrame = e => {
      const st = stageRef.current
      if ($picking.get() && e.button === 0 && e.target?.tagName === 'IFRAME' && st && st.contains(e.target)) holdRef.current?.(e)
    }
    window.addEventListener('pointerdown', onFrame, true)
    return () => { offs.forEach(off => off()); window.removeEventListener('pointerdown', onFrame, true) }
  }, [])
  // Held in the window's px: the frame may not be there yet (a page still loading); the frame's px when given.
  const hold = e => {
    e.preventDefault(); e.stopPropagation()
    if ($pickHeld.get() || !$picking.get()) return
    $pickHeld.set({ x: e.clientX, y: e.clientY, n: ++heldN })
    const st = stageRef.current, frame = () => (st?.querySelector('[data-frame="shown"] iframe') || st?.querySelector('[data-frame] iframe'))?.getBoundingClientRect()
    if ($pickOn.get()) giveHeld(portRef.current, frame) // it said so before this cover went
  }
  holdRef.current = hold
  // The press held shows it was taken (V6g: a sheet's draft came up to 2.9 s after it, nothing seen meanwhile): at
  // the point pressed, a ring turning (core's animate-spin), "Loading…" for its name: busy, not a comment's pin.
  const box = held && ref.current ? ref.current.getBoundingClientRect() : null
  return jsx('div', {
    ref, 'data-pick-hold': '', onPointerDown: hold, onClick: e => (e.preventDefault(), e.stopPropagation()),
    style: { position: 'absolute', inset: 0, zIndex: 2, cursor: 'crosshair', display: 'none' },
    children: box ? jsx('div', { role: 'status', 'aria-label': t('loading'), title: t('loading'), className: 'animate-spin', style: { position: 'absolute', left: held.x - box.left - PIN / 2, top: held.y - box.top - PIN / 2,
      width: PIN, height: PIN, borderRadius: '50%', border: `3px solid ${C.accent}`, borderTopColor: 'transparent', boxSizing: 'border-box', pointerEvents: 'none' } }) : null
  })
}

// A press held for the page ($pickHeld) is given to it (bridge "pick-at", with its n) and KEPT until a pick comes
// of it (the page's "picked" or "comment": picking then ends, dropHeld): given again every HOLD_AGAIN_MS (the page
// re-laid out, its node under the point replaced, a frame replaced by another: V6h, 1 of 22 picks of a deck's
// title lost). A page that picked nothing there says so ("pick-none": its chrome, its ground): let go at once. After
// HOLD_MAX_MS with no answer it is let go too, picking left on: what is under the point is not known, and only a
// part the page names is commented on (V6p: a point comment on a sheet's bar after 3 s). The page picks one n once.
// Given again to whichever frame says next that its click picks (useBridge).
const HOLD_AGAIN_MS = 500
const HOLD_MAX_MS = 3000
let heldN = 0, heldTo = null, heldT0 = 0, heldTimer = 0
function giveHeld(port, frame) {
  heldTo = { port, frame }
  if (!heldT0) heldT0 = Date.now()
  sendHeld()
}
function sendHeld() {
  clearTimeout(heldTimer)
  heldTimer = 0
  const q = $pickHeld.get(), f = heldTo?.frame()
  if (!q || !f || !$picking.get()) return
  if (Date.now() - heldT0 >= HOLD_MAX_MS) return dropHeld()
  postToPage({ current: heldTo.port }, 'pick-at', { x: q.x - f.left, y: q.y - f.top, n: q.n })
  heldTimer = setTimeout(sendHeld, HOLD_AGAIN_MS)
}
function dropHeld() {
  clearTimeout(heldTimer)
  heldTimer = 0; heldTo = null; heldT0 = 0
  $pickHeld.set(null)
}

/** The new comment's box's whole height as drawn (its fraction too), also while it is cut (box.maxH): what scrolls
 *  and what its text field gave up. */
const boxWhole = el => {
  const ta = el.querySelector('textarea'), give = ta ? Math.max(0, (parseFloat(ta.style.height) || 0) - ta.getBoundingClientRect().height) : 0
  return el.scrollHeight - el.clientHeight + el.getBoundingClientRect().height + give
}
/** The new comment's box open on the page (CommentPopover): what closes it, for a press outside it in the page
 *  (the bridge's "press-out"). */
let closeBox = null
/** The new comment written now closed: its words kept by its pin (pressed, it opens again with them), an empty
 *  one gone with its pin (a press outside its box, Esc in it). */
const closeDraft = () => { const d = $draft.get(); if (d) $draft.set(String(d.text || '').trim() ? { ...d, closed: true } : null) }
/** The in-place comment: a popover beside the element clicked, empty, Send to Hermes on (its checkbox). A press
 *  outside it and its pin, or Esc in it, closes it (closeDraft). In the page the bridge takes that press
 *  ("comment-open"): it reaches nothing there, as a press outside a menu; elsewhere in Hermes it does what it does.
 *  The other new comments kept ($kept) show their pins: one pressed opens its own box with its words. */
/** Ink on the accent in the plugin's own chrome: the theme's (C.onAccent) where small text reads on it, else black
 *  or white (hostTheme's readableInk); drawn again when the theme changes. */
function useAccentInk() {
  useValue($thumbRevision)
  return themeForThumbs().vars.accentFg || C.onAccent
}

function CommentPopover({ ctx, art, stageRef, portRef }) {
  const t = usePluginI18n(ID)
  const accentInk = useAccentInk()
  const draft = useValue($draft)
  const keptDrafts = useValue($kept)
  const cover = useValue($panelCover)
  const stage = stageRef.current
  const bw = stage ? stage.clientWidth : 1200
  const bh = stage ? stage.clientHeight : 800
  const docks = commentDocks(bw, cover) // the floating comments list leaves no room: the box is in the list
  const shut = Boolean(draft?.closed)
  const open = Boolean(draft?.rect) && !docks && !shut
  const boxRef = useRef(null)
  const pinRef = useRef(null)
  useEffect(() => {
    if (!open) return undefined
    closeBox = closeDraft
    postToPage(portRef, 'comment-open', { on: true })
    const down = e => {
      const at = e.target
      if (boxRef.current?.contains(at) || pinRef.current?.contains(at)) return
      // the stage's frame itself: a press Chromium gave this document, not the page (PickHold)
      if (at?.tagName === 'IFRAME' && stageRef.current?.contains(at)) { e.preventDefault(); e.stopPropagation() }
      closeDraft()
    }
    const off = listen(CTX, window, 'pointerdown', down, true)
    const offEsc = listen(CTX, window, 'keydown', e => { if (e.key === 'Escape' && !e.defaultPrevented && $hostMenus.get() === 0) closeDraft() }) // Esc outside it too: a popover's
    return () => { off(); offEsc(); closeBox = null; postToPage(portRef, 'comment-open', { on: false }) }
  }, [open])
  const [boxH, setBoxH] = useState(170)
  useLayoutEffect(() => {
    const el = boxRef.current
    if (!el) return undefined
    // Its whole height, also while it is cut to the room left (box.maxH): else the cut would be its height.
    const measure = () => setBoxH(boxWhole(el) || 170)
    measure()
    let ro = null
    try { ro = new ResizeObserver(measure); ro.observe(el) } catch {}
    return () => ro?.disconnect()
  }, [Boolean(draft?.rect), docks, shut])
  // A box drawn again (its part back in sight, V6n) is a new element the observer above does not watch: its height
  // read as drawn, else it stays placed for the last box's (it lay over its pin)
  useLayoutEffect(() => {
    const el = boxRef.current, hh = el && boxWhole(el)
    if (hh && Math.abs(hh - boxH) > 0.5) setBoxH(hh)
  })
  // The stage narrows or grows (the comments list opens beside it, the window is resized): placed again.
  const [, setStageTick] = useState(0)
  const any = Boolean(draft?.rect) || keptDrafts.length > 0
  useLayoutEffect(() => {
    const el = stageRef.current
    if (!el || !any) return undefined
    let ro = null
    try { ro = new ResizeObserver(() => setStageTick(n => n + 1)); ro.observe(el) } catch {}
    return () => ro?.disconnect()
  }, [any])
  // placed again only when what it is placed by changed (not at every letter typed: it weighs every spot)
  const placed = useRef({ k: '', v: null })
  const keptPlaced = useRef(new Map()) // a kept draft's pin, by what it is placed by
  const kept = useRef({ anchor: null, side: null, rel: null }) // the box's side and where pin and box sit by the part, while this draft is open (commentLayout)
  if (!any) return null
  // A pin over the popover's layer: whatever the placement, it is never covered. Pressed (a box closed with its
  // words), its box opens again.
  const pinEl = (pin, onOpen, ref, key) => jsx('div', { ref, ...(onOpen ? { role: 'button', tabIndex: 0, title: t('comment'), 'aria-label': t('comment'), className: FOCUS,
    onPointerDown: e => (e.preventDefault(), onOpen()), onKeyDown: e => (e.key === 'Enter' || e.key === ' ') && (e.preventDefault(), onOpen()) } : {}),
    style: { position: 'absolute', left: pin.x, top: pin.y, zIndex: 28, width: pin.s, height: pin.s, borderRadius: '50%', background: C.accent, color: accentInk, border: `2px solid ${C.bg}`, boxSizing: 'border-box', fontSize: Math.round(pin.s * 0.42), fontWeight: 700, display: 'flex', alignItems: 'center', justifyContent: 'center', cursor: onOpen ? 'pointer' : 'default' }, children: t('you').slice(0, 1) }, key)
  const wasPlaced = keptPlaced.current
  keptPlaced.current = new Map()
  const keptPins = keptDrafts.map((d, i) => {
    if (d.gone || !d.rect) return null // in the comments list
    const kk = JSON.stringify([d.rect, bw, bh, cover]), was = wasPlaced.get(d)
    const pin = was && was.kk === kk ? was.pin : commentLayout(d.rect, bw, bh, BOX_MIN_H, cover).pin
    keptPlaced.current.set(d, { kk, pin })
    return pin ? pinEl(pin, () => reopenKept(d), null, `kept${i}`) : null
  })
  if (!draft?.rect) return jsx('div', { children: keptPins })
  if (kept.current.anchor !== draft.anchor) kept.current = { anchor: draft.anchor, side: null, rel: null }
  // its height as drawn now (the observer's may lag a late change: V6g, placed for 139 px, drawn 141, 7 px off its part),
  // its fraction too (V6k: offsetHeight 142 drawn 142.1 at 125 %, the box 3.9 px off a field)
  const be = boxRef.current, hNow = Math.ceil(((be && be.isConnected && boxWhole(be)) || boxH) - 1e-3) // the same whole px drawn or not (reopened)
  const pk = JSON.stringify([draft.rect, bw, bh, hNow, cover, kept.current.side])
  if (placed.current.k !== pk) {
    placed.current = { k: pk, v: commentLayout(draft.rect, bw, bh, hNow, cover, kept.current.side, kept.current.rel) }
    kept.current.rel = placed.current.v.rel
  }
  const box = shut ? null : placed.current.v.box, pin = draft.gone ? null : placed.current.v.pin
  if (box && be && be.isConnected) kept.current.side = box.side // placed for its height as drawn
  const label = anchorTitle(draft.anchor, t('selectedPart'))
  const reopen = () => ($picking.set(false), $draft.set({ ...$draft.get(), closed: false }))
  return jsxs('div', {
    children: [
      ...keptPins,
      pin ? pinEl(pin, shut ? reopen : null, pinRef) : null,
      box
        ? jsxs('div', {
            ref: boxRef,
            style: { position: 'absolute', left: box.x, top: box.y, zIndex: 27, width: COMMENT_W, maxHeight: box.maxH, overflowY: 'auto', display: 'flex', flexDirection: 'column', boxSizing: 'border-box', padding: 12, borderRadius: C.rLg, border: `1px solid ${C.line}`, background: C.bg, boxShadow: C.shadowPop },
            children: [
              label ? jsx('div', { style: { flexShrink: 0, fontSize: 13, color: C.text3, marginBottom: 4, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }, children: label }) : null,
              jsx(DraftForm, { ctx, art, draft, onEsc: closeDraft, compact: true })
            ]
          })
        : null
    ]
  })
}

function DockView({ ctx }) {
  useValue($selected)
  const dm = useValue($dockMaking)
  const makings = useValue($makings)
  const body = dm ? (makings[dm] ? jsx(MakingView, { ctx, m: makings[dm] }) : null) : current() ? jsx(Viewer, { ctx, docked: true }) : null
  // The pane is its own surface beside the chat: its toasts show here too (the page's Toast is not mounted).
  return jsxs('div', { style: { position: 'relative', height: '100%', minHeight: 0 }, children: [body, jsx(Toast, {})] })
}

const TOOL_STEP_KEYS = new Set(['stepCheck', 'stepRead', 'stepEdit', 'stepWork'])
/** The step line: what Hermes is doing now, from the chat's own tool events. */
function stepText(t, m, name) {
  if (m.step === 'guide') return t('stepGuide', name)
  if (m.step === 'write') return t('stepWrite', name)
  if (m.step === 'publish') return t('stepPublish')
  if (m.step === 'tool') return t(TOOL_STEP_KEYS.has(m.tool) ? m.tool : 'stepWork')
  return t('stepThink')
}

const elapsedText = ms => {
  const s = Math.max(0, Math.floor(ms / 1000))
  return s >= 60 ? `${Math.floor(s / 60)}m ${String(s % 60).padStart(2, '0')}s` : `${s}s`
}

/** The tile while an artifact is being made (until its publish swaps the tile to it): the type, the title
 *  once known, the time it has taken, one line for the current step, and a quiet outline of the type. */
function MakingView({ ctx, m }) {
  const t = usePluginI18n(ID)
  const expanded = useValue($dockPos) === 'center'
  const dockFloat = useValue($dockFloat)
  const name = m.type ? t(`type_${m.type}`) : t('makingArtifact')
  const one = { overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }
  return jsxs('div', {
    [CHAT_ROOT]: '',
    style: { ...font, height: '100%', display: 'flex', flexDirection: 'column', background: C.bg, color: C.fg },
    children: [
      jsxs('div', {
        style: { display: 'flex', alignItems: 'center', gap: 10, height: 48, flexShrink: 0, padding: '0 10px', borderBottom: `1px solid ${C.line}` },
        children: [
          jsx(TypeBadge, { type: m.type || 'page', size: 28 }),
          jsxs('div', { style: { display: 'flex', flexDirection: 'column', minWidth: 0, flex: 1 }, children: [
            jsx('span', { style: { ...one, fontWeight: 600, fontSize: 14 }, children: m.title || name }),
            jsx('span', { style: { ...one, fontSize: 12, color: C.text3 }, children: m.title ? `${name} · ${t('makingTag')}` : t('makingTag') })
          ] }),
          // The same chat layouts as an artifact's header (Header): the placeholder moves with them.
          expanded
            ? jsx(ChatSwitch, { t, beside: { icon: 'collapse', label: t('showChat'), onClick: () => chatDocked(ctx) }, popup: dockFloat, onPopup: () => chatPopup(ctx) })
            : jsx(ChatSwitch, { t, popup: false, onPopup: () => chatPopup(ctx) }),
          jsx(IconButton, { icon: 'close', title: t('close'), onClick: () => closeMaking(m.session), small: true })
        ]
      }),
      jsxs('div', {
        style: { position: 'relative', flex: 1, minHeight: 0, display: 'flex', flexDirection: 'column' },
        children: [
          jsx(MakingLine, { ctx, m }),
          jsx(MakingSkeleton, { type: m.type }),
          // Popup layout: the chat it is being made in, floating over the outline.
          expanded && dockFloat
            ? jsx(FloatingChat, { ctx, sid: m.session, onClose: () => (setPop('tile', false), $dockFloat.set(false)), onDock: () => chatDocked(ctx) }, m.session)
            : null
        ]
      })
    ]
  })
}

/** What Hermes is doing in a making, and the time it has taken: in the placeholder, or as a band under the
 *  header of the chat's artifact already open in the pane (a second artifact made in that chat). */
function MakingLine({ ctx, m, band = false }) {
  const t = usePluginI18n(ID)
  const [, setTick] = useState(0)
  useEffect(() => every(ctx, () => setTick(n => n + 1), 1000), [])
  const name = m.type ? t(`type_${m.type}`) : t('makingArtifact')
  const step = stepText(t, m, name)
  // An artifact there is, being changed (onMaking, onTool): its name, never "a new one".
  const edited = m.edit ? $list.get().find(a => a.id === m.edit) : null
  return jsxs('div', {
    role: 'status',
    'aria-live': 'polite',
    style: { display: 'flex', alignItems: 'center', gap: 8, flexShrink: 0, padding: band ? '6px 12px' : '10px 14px', fontSize: band ? 12 : 13,
      color: C.text2, ...(band ? { borderBottom: `1px solid ${C.line}` } : {}) },
    children: [
      jsx('span', { style: { overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap', flex: 1, minWidth: 0 },
        children: band ? `${edited ? t('editingBand', edited.title) : t('makingBand', name)} · ${step}` : step }),
      jsx('span', { style: { flexShrink: 0, color: C.text3, fontVariantNumeric: 'tabular-nums' }, children: elapsedText(Date.now() - (m.started || Date.now())) })
    ]
  })
}

/** A still outline of the type being made (core's animate-pulse), in the theme's hover tint. */
function MakingSkeleton({ type }) {
  const box = (key, style) => jsx('div', { key, style: { borderRadius: C.rMd, background: C.hover, flexShrink: 0, ...style } })
  const bar = (key, width, height = 10) => box(key, { width, height, borderRadius: C.rSm })
  let body
  if (type === 'slides' || type === 'motion') body = [box('s', { width: '100%', aspectRatio: '16 / 9' }), bar('a', '45%', 14), bar('b', '30%')]
  else if (type === 'dashboard') {
    body = [
      jsx('div', { key: 'k', style: { display: 'grid', gridTemplateColumns: 'repeat(3, 1fr)', gap: 10 }, children: [0, 1, 2].map(i => box(i, { height: 56 })) }),
      box('c', { height: 180 }),
      box('d', { height: 120 })
    ]
  } else if (type === 'sheet') {
    body = Array.from({ length: 10 }, (_, i) => jsx('div', { key: i, style: { display: 'grid', gridTemplateColumns: '2fr 1fr 1fr 1fr', gap: 6 },
      children: [0, 1, 2, 3].map(j => box(j, { height: 18, borderRadius: C.rSm })) }))
  } else body = [bar('h', '55%', 18), bar('a', '90%'), bar('b', '80%'), bar('c', '85%'), box('i', { height: 140 }), bar('d', '70%'), bar('e', '60%')]
  return jsx('div', {
    className: 'animate-pulse',
    'aria-hidden': true,
    style: { flex: 1, minHeight: 0, overflow: 'hidden', padding: '6px 14px 14px', display: 'flex', flexDirection: 'column', gap: 12 },
    children: body
  })
}

const REACTIONS = ['👍', '❤️', '🎉', '✅', '👀', '😄']
/** Emoji reactions under a comment: the ones given, and a button to add one. */
function Reactions({ c, ctx, art }) {
  const t = usePluginI18n(ID)
  const [picking, setPicking] = useState(false)
  const given = Object.entries(c.reactions || {}).filter(([, who]) => who.length)
  const toggle = async (e, emoji) => {
    e.stopPropagation()
    setPicking(false)
    await ctx.rest(`/artifacts/${enc(art.id)}/comments/${enc(c.id)}/react`, { method: 'POST', body: { emoji } }).catch(() => {})
    loadComments(ctx)
  }
  const pill = (emoji, n, mine) => jsx('button', { type: 'button', key: emoji, onClick: e => toggle(e, emoji), className: PILL,
    style: { ...font, display: 'inline-flex', alignItems: 'center', gap: 4, height: 22, padding: '0 7px', cursor: 'pointer', fontSize: 12,
      border: `1px solid ${mine ? C.accent : C.line}`, background: mine ? C.accentBg : 'transparent', color: C.text2 },
    children: n ? `${emoji} ${n}` : emoji })
  return jsxs('div', {
    style: { display: 'flex', flexWrap: 'wrap', gap: 4, marginTop: 6, alignItems: 'center' },
    children: [
      ...given.map(([emoji, who]) => pill(emoji, who.length, who.includes('user'))),
      picking
        ? jsx('span', { style: { display: 'inline-flex', gap: 2 }, children: REACTIONS.map(emoji => pill(emoji, 0, false)) })
        : jsx('button', { type: 'button', title: t('react'), 'aria-label': t('react'), onClick: e => (e.stopPropagation(), setPicking(true)), className: PILL,
            style: { ...font, height: 22, padding: '0 7px', border: `1px solid ${C.line}`, background: 'transparent', color: C.text3, cursor: 'pointer', fontSize: 12 },
            children: '☺+' })
    ]
  })
}

/** A comment's words edited in place: Save keeps them (Ctrl+Enter too), Cancel or Esc leaves them as they were. */
function CommentEdit({ c, ctx, art, onDone }) {
  const t = usePluginI18n(ID)
  const accentInk = useAccentInk()
  const [text, setText] = useKeptWords(`edit:${c.id}`, c.text)
  const over = charsOver(text, COMMENT_CHARS), ready = Boolean(text.trim()) && !over
  const close = () => (setText(c.text), onDone())
  const save = async () => {
    if (!ready) return
    try {
      await ctx.rest(`/artifacts/${enc(art.id)}/comments/${enc(c.id)}/edit`, { method: 'POST', body: { text } })
    } catch (e) {
      return toast(errText(e), 'error') // the words stay in the field
    }
    close()
    loadComments(ctx)
  }
  const button = { ...font, height: 26, border: 0, fontSize: 12, cursor: 'pointer' }
  return jsxs('div', {
    onClick: e => e.stopPropagation(),
    style: { display: 'flex', flexDirection: 'column', gap: 8 },
    children: [
      jsx('textarea', {
        autoFocus: true, value: text, rows: 3, 'aria-label': t('editComment'), className: INPUT,
        onChange: e => setText(e.target.value),
        onKeyDown: e => {
          if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); close() }
          if (e.key === 'Enter' && (e.metaKey || e.ctrlKey)) { e.preventDefault(); save() }
        },
        style: { ...font, resize: 'none', boxSizing: 'border-box', padding: 8, borderWidth: 1, borderStyle: 'solid', color: C.fg, fontSize: 13, lineHeight: 1.45 }
      }),
      jsx(TooLong, { over }),
      jsxs('div', { style: { display: 'flex', justifyContent: 'flex-end', gap: 8 }, children: [
        jsx('button', { type: 'button', onClick: close, className: TEXT_BTN, style: { ...button, padding: '0 10px', border: `1px solid ${C.line}`, background: 'transparent', color: C.text2 }, children: t('cancel') }),
        jsx('button', { type: 'button', onClick: save, disabled: !ready, className: TEXT_BTN, style: { ...button, padding: '0 12px', background: C.accent, color: accentInk, opacity: ready ? 1 : 0.5 }, children: t('save') })
      ] })
    ]
  })
}

function CommentItem({ c, n, replies, ctx, art, onShow }) {
  const t = usePluginI18n(ID)
  const [text, setText] = useKeptWords(`reply:${c.id}`)
  const [send, setSend] = useKeptWords(`send:${c.id}`, true) // Send to Hermes: with the reply's words, never ticked again by itself
  const [replying, setReplying] = useState(Boolean(text))
  const [menu, setMenu] = useState(null) // null, 'actions', or 'confirm' (the delete's yes)
  const [editing, setEditing] = useState(wordsAway.has(`edit:${c.id}`))
  const removeThread = async () => {
    setMenu(null)
    await ctx.rest(`/artifacts/${enc(art.id)}/comments/${enc(c.id)}`, { method: 'DELETE' }).catch(e => toast(errText(e), 'error'))
    loadComments(ctx)
  }
  const actions = menu === 'confirm'
    ? [{ key: 'delete', icon: 'trash', label: t('deleteThreadConfirm'), sub2: t('deleteThreadSub'), danger: true, onClick: removeThread }]
    : [c.author === 'user' ? { icon: 'pencil', label: t('editComment'), onClick: () => (setMenu(null), setEditing(true)) } : null,
        // the same row asks for the yes (the trash's Delete forever pattern), keeping the focus
        { key: 'delete', icon: 'trash', label: t('deleteThread'), danger: true, onClick: () => setMenu('confirm') }]
  const who = cc => jsx('span', { style: { fontSize: 12, fontWeight: 600, color: cc.author === 'hermes' ? C.accent : C.fg }, children: cc.author === 'hermes' ? t('hermes') : t('you') })
  const label = useValue($pinLabels)[c.id]
  const where = anchorTitle(label ? { ...c.anchor, label } : c.anchor, t('selectedPart'))
  const focusPin = useValue($focusPin)
  const focused = !!n && focusPin === n
  const placeGone = useValue($pinsGone).includes(c.id)
  const inPage = c.anchor?.selector && !placeGone
  const boxRef = useRef(null)
  useEffect(() => {
    if (!focused) return
    boxRef.current?.scrollIntoView?.({ block: 'nearest' })
    const timer = setTimeout(() => $focusPin.set(0), 1600)
    return () => clearTimeout(timer)
  }, [focused])
  return jsxs('div', {
    ref: boxRef,
    // A click on the thread, or its Show, shows its element in the page (flashed there): docked beside it, and
    // on a whole-stage list (narrow) back on the artifact first, the list kept for the Comment button (onShow).
    onClick: () => inPage && onShow(c),
    style: { padding: 12, borderRadius: C.rLg, border: `1px solid ${focused ? C.accent : 'transparent'}`, background: C.card, opacity: c.resolved ? 0.6 : 1, cursor: inPage ? 'pointer' : 'default', transition: 'border-color .3s' },
    children: [
      jsxs('div', {
        style: { display: 'flex', alignItems: 'center', gap: 8, marginBottom: 6 },
        children: [
          n ? jsx('span', { style: { minWidth: 18, height: 18, borderRadius: 999, background: C.accentBg, color: C.accent, fontSize: 11, fontWeight: 500, display: 'inline-flex', alignItems: 'center', justifyContent: 'center' }, children: String(n) }) : null,
          who(c),
          jsx('span', { style: { fontSize: 11, color: C.text3 }, children: jsx(Ago, { ts: c.ts }) }),
          jsx('div', { style: { flex: 1 } }),
          inPage
            ? jsx('button', { type: 'button', title: t('showInPage'), onClick: e => (e.stopPropagation(), onShow(c)), className: TEXT_BTN,
                style: { ...font, border: 0, background: 'transparent', color: C.accent, fontSize: 11, cursor: 'pointer' }, children: t('show') })
            : null,
          jsx('button', {
            type: 'button',
            onClick: async e => {
              e.stopPropagation()
              await ctx.rest(`/artifacts/${enc(art.id)}/comments/${enc(c.id)}/resolve`, { method: 'POST', body: { resolved: !c.resolved } }).catch(() => {})
              loadComments(ctx)
            },
            className: TEXT_BTN,
            style: { ...font, border: 0, background: 'transparent', color: C.text2, fontSize: 11, cursor: 'pointer' },
            children: c.resolved ? t('reopen') : t('resolve')
          }),
          jsxs('span', { onClick: e => e.stopPropagation(), style: { position: 'relative', display: 'flex', flexShrink: 0 }, children: [
            jsx(IconButton, { icon: 'more', title: t('commentActions'), small: true, active: !!menu, onClick: () => setMenu(menu ? null : 'actions') }),
            menu ? jsx(PopMenu, { align: 'right', width: 240, onClose: () => setMenu(null), items: actions }) : null
          ] })
        ]
      }),
      where ? jsx('div', { style: { fontSize: 12, color: C.text3, borderLeft: `2px solid ${C.line}`, paddingLeft: 8, marginBottom: 6, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }, children: where }) : null,
      placeGone ? jsx('div', { style: { fontSize: 12, color: C.text3, marginBottom: 6 }, children: t('placeGone') }) : null,
      editing
        ? jsx(CommentEdit, { c, ctx, art, onDone: () => setEditing(false) })
        : jsx('div', { style: { fontSize: 13, color: C.fg, whiteSpace: 'pre-wrap' }, children: c.text }),
      jsx(Reactions, { c, ctx, art }),
      ...replies.map(r =>
        jsxs('div', { style: { marginTop: 10, paddingTop: 8, borderTop: `1px solid ${C.line}` }, children: [jsxs('div', { style: { display: 'flex', gap: 8, marginBottom: 4 }, children: [who(r), jsx('span', { style: { fontSize: 11, color: C.text3 }, children: jsx(Ago, { ts: r.ts }) })] }), jsx('div', { style: { fontSize: 13, color: C.fg, whiteSpace: 'pre-wrap' }, children: r.text })] }, r.id)
      ),
      c.resolved
        ? null
        : replying
          ? jsx(CommentForm, {
              ctx,
              art,
              parent: c.id,
              anchor: c.anchor,
              onDone: () => (setReplying(false), setSend(true)),
              text,
              setText,
              send,
              setSend
            })
          : jsx('button', {
              type: 'button',
              onClick: e => (e.stopPropagation(), setReplying(true)),
              className: TEXT_BTN,
              style: { ...font, marginTop: 8, border: 0, background: 'transparent', color: C.text2, fontSize: 12, cursor: 'pointer', padding: '0 2px' },
              children: t('reply')
            })
    ]
  })
}

/** A new comment's form: its words and Send to Hermes are the draft's own, kept and back with it. */
function DraftForm({ draft, ...form }) {
  return jsx(CommentForm, { ...form, anchor: draft.anchor, onDone: () => dropDraft(draft.id), text: draft.text || '', setText: text => editDraft(draft.id, { text }),
    send: draft.send !== false, setSend: send => editDraft(draft.id, { send }) })
}

function CommentForm({ ctx, art, parent = null, anchor = null, onDone, onEsc = null, text, setText, send, setSend, compact = false }) {
  const t = usePluginI18n(ID)
  const accentInk = useAccentInk()
  const [busy, setBusy] = useState(false)
  const body = text.trim().replace(/^@Hermes\b[\s,:]*/i, ''), over = charsOver(body, COMMENT_CHARS)
  const submit = async () => {
    if (!body || over || busy) return
    const gesture = navigator.userActivation?.isActive === true
    setBusy(true)
    let c
    try {
      c = await ctx.rest(`/artifacts/${enc(art.id)}/comments`, { method: 'POST', body: { text: body, anchor, parent, version: $shown.get() ?? art.version } })
    } catch (err) {
      return toast(errText(err), 'error')
    } finally {
      setBusy(false)
    }
    // Stored: the form is over whatever becomes of the message, or a second Save would store it twice.
    setText('')
    onDone()
    loadComments(ctx)
    if (!send) return
    try {
      askedEdit(art)
      const where = anchor ? `${anchor.label || 'element'} “${(anchor.text || '').slice(0, 80)}”` : ''
      const msg = art.type === 'doc'
        ? T('docCommentMsg', art.title, art.id, parent || c.id, anchor, body)
        : art.type === 'sheet'
        ? T('sheetCommentMsg', art.title, art.id, parent || c.id, anchor, body)
        : art.type === 'board'
        ? T('boardCommentMsg', art.title, art.id, parent || c.id, anchor, body)
        : t('commentMsg', art.title, art.id, parent || c.id, where, body)
      const mode = await toChat(msg, gesture, art, { words: body, target: anchor ? { label: anchorTitle(anchor, t('selectedPart')), selector: anchor.selector, kept: anchor.text, near: anchor.near } : null })
      toast(mode === 'submitted' || mode === 'submitted-new' ? t('sent') : mode === 'draft' ? t('drafted') : t('notDelivered'))
    } catch {
      toast(t('notDelivered'), 'error')
    }
  }
  // Discard (its button; Esc in a reply or the list's form): the words go with the form. Esc in the popover's
  // closes it as a press outside does (onEsc: closeDraft).
  const discard = () => (setText(''), onDone())
  // It grows with its words up to TEXT_MAX_H, then scrolls: no resize grip.
  const area = useRef(null)
  useLayoutEffect(() => {
    const el = area.current
    if (!el) return
    el.style.height = 'auto'
    const full = el.scrollHeight + el.offsetHeight - el.clientHeight
    el.style.height = `${Math.min(full, TEXT_MAX_H)}px`
    el.style.overflowY = full > TEXT_MAX_H ? 'auto' : 'hidden'
  }, [text])
  return jsxs('div', {
    onClick: e => e.stopPropagation(),
    // cut (box.maxH), its text field gives up its room down to one line: the buttons stay in sight
    style: { display: 'flex', flexDirection: 'column', gap: 8, marginTop: 8, ...(compact ? { flex: '1 1 auto', minHeight: 0 } : {}) },
    children: [
      jsx('textarea', {
        ref: area,
        autoFocus: true,
        value: text,
        rows: compact ? 2 : 3,
        onChange: e => setText(e.target.value),
        onFocus: e => e.target.setSelectionRange(e.target.value.length, e.target.value.length),
        onKeyDown: e => {
          if (e.key === 'Escape') return (e.preventDefault(), onEsc ? onEsc() : discard())
          if (e.key === 'Enter' && (e.metaKey || e.ctrlKey || (compact && !e.shiftKey && !e.nativeEvent.isComposing))) {
            e.preventDefault()
            submit()
          }
        },
        'aria-label': t('comment'),
        className: INPUT,
        style: { ...font, resize: 'none', boxSizing: 'border-box', padding: 8, borderWidth: 1, borderStyle: 'solid', color: C.fg, fontSize: 13, lineHeight: 1.45, ...(compact ? { flexShrink: 1, minHeight: TEXT_MIN_H } : {}) }
      }),
      jsx(TooLong, { over, style: { flexShrink: 0 } }),
      jsxs('div', {
        style: { display: 'flex', alignItems: 'center', gap: 8, flexShrink: 0 },
        children: [
          jsxs('label', { style: { display: 'flex', alignItems: 'center', gap: 6, fontSize: 12, color: C.text2, cursor: 'pointer', minWidth: 0 }, children: [jsx('input', { type: 'checkbox', className: FOCUS, checked: send, onChange: e => setSend(e.target.checked) }), t('sendToHermes')] }),
          jsx('div', { style: { flex: 1 } }),
          // The new comment's box and a reply: one form, one look (Discard, Save).
          jsx('button', { type: 'button', onClick: discard, className: TEXT_BTN, style: { ...font, flexShrink: 0, height: 26, padding: '0 10px', border: `1px solid ${C.line}`, background: 'transparent', color: C.text2, fontSize: 12, cursor: 'pointer' }, children: t('discard') }),
          jsx('button', { type: 'button', onClick: submit, disabled: busy || over > 0 || !text.trim(), className: TEXT_BTN, style: { ...font, flexShrink: 0, height: 26, padding: '0 12px', border: 0, background: C.accent, color: accentInk, fontSize: 12, cursor: 'pointer', opacity: busy || over || !text.trim() ? 0.5 : 1 }, children: t('save') })
        ]
      })
    ]
  })
}

function CommentsPanel({ ctx, art, portRef }) {
  const t = usePluginI18n(ID)
  const comments = useValue($comments)
  const picking = useValue($picking)
  const draft = useValue($draft)
  const keptDrafts = useValue($kept)
  // New comments with no pin to press: made without a place, or theirs is not in the page now.
  const pinless = [draft?.closed ? draft : null, ...keptDrafts].filter(d => d && (!d.rect || d.gone))
  const [filter, setFilter] = useState('open') // Open / Resolved / All
  const roots = comments.filter(c => !c.parent)
  const open = roots.filter(c => !c.resolved)
  const done = roots.filter(c => c.resolved)
  const replies = id => comments.filter(c => c.parent === id)
  // What the list says when the tab shown has nothing, the same for every type: none at all, or none open /
  // resolved while the other tab has some.
  const empty = !roots.length ? 'noComments' : filter === 'open' && !open.length ? 'noOpenComments' : filter === 'resolved' && !done.length ? 'noResolvedComments' : null
  // Docked or floating by the row's width (panelMode).
  const box = useRef(null)
  const [rowW, setRowW] = useState(0)
  const cover = useValue($panelCover)
  const here = useValue($panelHere)
  const mode = panelMode(rowW, picking, here)
  useLayoutEffect(() => {
    const host = box.current?.parentElement
    if (!host) return undefined
    const check = () => setRowW(host.clientWidth)
    check()
    const ro = new ResizeObserver(check)
    ro.observe(host)
    return () => ro.disconnect()
  }, [])
  // Floating, it covers the stage's right: the new comment's pin and box keep out of it. Closed or gone: nothing.
  useLayoutEffect(() => { $panelCover.set(mode.cover) }, [mode.cover])
  useLayoutEffect(() => { $panelShown.set(!mode.hidden) }, [mode.hidden])
  useLayoutEffect(() => () => ($panelCover.set(0), $panelShown.set(false)), [])
  // A picked element's comment whose box has no room left of the floating list is written here.
  const docked = Boolean(draft?.rect) && commentDocks(rowW, cover)
  // A thread shown in the page: the whole-stage list steps aside for it (Back to the artifact) and comes back,
  // by the Comment button, where it was scrolled to.
  const listRef = useRef(null)
  const keptTop = useRef(null)
  const onShow = c => {
    if (mode.full) {
      keptTop.current = listRef.current ? listRef.current.scrollTop : null
      $panelHere.set(false); $picking.set(false); shelveDraft()
    }
    postToPage(portRef, 'flash', { selector: c.anchor.selector, kept: String(c.anchor.text || ''), near: String(c.anchor.near || '') })
  }
  useLayoutEffect(() => {
    if (mode.hidden || keptTop.current == null || !listRef.current) return
    listRef.current.scrollTop = keptTop.current
    keptTop.current = null
  }, [mode.hidden])
  return jsxs('aside', {
    ref: box,
    style: panelStyle(mode),
    children: [
      jsxs('div', {
        style: { display: 'flex', alignItems: 'center', gap: 8, height: 44, padding: '0 8px 0 14px', borderBottom: `1px solid ${C.line}` },
        children: [
          // The whole stage: Back to the artifact (it closes here only; docked again it opens by itself). A pane header's
          // buttons, Hermes' 24 px (V6w: 30 px here).
          mode.full ? jsx(IconButton, { icon: 'back', title: t('backToArtifact'), onClick: () => ($panelHere.set(false), $picking.set(false), shelveDraft()), small: true }) : null,
          jsx('span', { style: { flex: 1, minWidth: 0, fontSize: 13, fontWeight: 600, color: C.fg, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }, children: t('comments') }),
          jsx(IconButton, { icon: 'comment', label: t('addComment'), active: picking, armed: picking, title: t('addComment'), onClick: () => (shelveDraft(), $picking.set(!picking)), small: true }),
          mode.full ? null : jsx(IconButton, { icon: 'close', title: t('close'), onClick: () => ($panel.set(false), $panelHere.set(false), $picking.set(false)), small: true })
        ]
      }),
      jsxs('div', {
        ref: listRef,
        style: { flex: 1, minHeight: 0, overflowY: 'auto', padding: 12, display: 'flex', flexDirection: 'column', gap: 10 },
        children: [
          draft && !draft.closed && (!draft.rect || docked)
            ? jsxs('div', {
                style: { padding: 12, borderRadius: C.rLg, border: `1px solid ${C.accent}`, background: C.card },
                children: [
                  draft.anchor ? jsx('div', { style: { fontSize: 12, color: C.text3, borderLeft: `2px solid ${C.accent}`, paddingLeft: 8, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }, children: anchorTitle(draft.anchor, t('selectedPart')) }) : null,
                  jsx(DraftForm, { ctx, art, draft })
                ]
              })
            : null,
          ...pinless.map(d => jsxs('button', {
            type: 'button', className: TEXT_BTN, title: t('comment'),
            onClick: () => (d === draft ? editDraft(d.id, { closed: false }) : reopenKept(d)),
            style: { ...font, display: 'block', width: '100%', flexShrink: 0, textAlign: 'left', padding: 12, borderRadius: C.rLg, border: `1px dashed ${C.line}`, background: 'transparent', color: C.fg, fontSize: 13, cursor: 'pointer' },
            children: [
              d.anchor ? jsx('div', { style: { fontSize: 12, color: C.text3, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }, children: anchorTitle(d.anchor, t('selectedPart')) }) : null,
              jsx('span', { style: { whiteSpace: 'pre-wrap' }, children: d.text })
            ]
          }, `draft${d.id}`)),
          roots.length
            ? jsx('div', {
                style: { display: 'flex', gap: 2, padding: 2, borderRadius: C.rMd, background: C.hover, alignSelf: 'flex-start' },
                children: [['open', t('fOpen'), open.length], ['resolved', t('fResolved'), done.length], ['all', t('fAll'), roots.length]].map(([k, label, n]) =>
                  jsx('button', { type: 'button', key: k, onClick: () => setFilter(k), 'aria-pressed': filter === k, className: TEXT_BTN,
                    style: { ...font, border: 0, padding: '3px 9px', fontSize: 12, cursor: 'pointer', background: filter === k ? C.card : 'transparent', color: filter === k ? C.fg : C.text3 },
                    children: `${label} ${n}` }))
              })
            : null,
          !draft && !pinless.length && !picking && empty ? jsx('p', { style: { fontSize: 12, color: C.text3, lineHeight: 1.5, margin: 0 }, children: t(empty) }) : null,
          ...(filter !== 'resolved' ? open.map((c, i) => jsx(CommentItem, { c, n: c.anchor?.selector ? open.filter(x => x.anchor?.selector).indexOf(c) + 1 : 0, replies: replies(c.id), ctx, art, onShow }, c.id)) : []),
          ...(filter !== 'open' ? done.map(c => jsx(CommentItem, { c, n: 0, replies: replies(c.id), ctx, art, onShow }, c.id)) : [])
        ]
      })
    ]
  })
}

const ASK_W = 560, ASK_BUTTON = 40, ASK_INSET = 28, ASK_DRAG_PX = 4
const ASK_OVER_BAR = 76, ASK_OVER_SHEET_BAR = 96 // a type's own bar lies along the bottom of its page (a sheet's over its tabs): above it

/** The round button over a free-form page: opens the composer; dragged, it stays where it was put. */
function AskButton({ ctx, stageRef, onOpen }) {
  const t = usePluginI18n(ID)
  const ink = useAccentInk()
  const [at, setAt] = useState(() => { const kept = ctx.storage.get('askButtonAt'); return kept && isFinite(kept.right) && isFinite(kept.bottom) ? kept : { right: ASK_INSET, bottom: ASK_INSET } })
  const press = useRef(null) // {x, y, at, moved}
  const inside = p => {
    const box = stageRef.current?.getBoundingClientRect()
    const most = side => Math.max(4, (box ? box[side] : 0) - ASK_BUTTON - 4)
    return { right: Math.min(Math.max(4, p.right), most('width')), bottom: Math.min(Math.max(4, p.bottom), most('height')) }
  }
  const shown = inside(at)
  return jsx('button', {
    type: 'button',
    'data-ha-ask': '',
    'aria-label': t('askHermes'),
    title: `${t('askHermes')}\n${t('askDrag')}`,
    onPointerDown: e => {
      if (e.button) return
      press.current = { x: e.clientX, y: e.clientY, at: shown, moved: false }
      try { e.currentTarget.setPointerCapture(e.pointerId) } catch {}
    },
    onPointerMove: e => {
      const p = press.current
      if (!p) return
      const dx = e.clientX - p.x, dy = e.clientY - p.y
      if (!p.moved && Math.hypot(dx, dy) < ASK_DRAG_PX) return
      p.moved = true
      setAt(inside({ right: p.at.right - dx, bottom: p.at.bottom - dy }))
    },
    onPointerUp: () => {
      const moved = press.current?.moved
      if (moved) ctx.storage.set('askButtonAt', at)
      press.current = moved ? { ended: true } : null
    },
    onPointerCancel: () => { press.current = null },
    onClick: () => {
      const dragged = press.current?.ended
      press.current = null
      if (!dragged) onOpen()
    },
    className: PILL,
    style: { position: 'absolute', right: shown.right, bottom: shown.bottom, zIndex: 3, width: ASK_BUTTON, height: ASK_BUTTON, display: 'flex', alignItems: 'center', justifyContent: 'center',
      padding: 0, border: 0, background: C.accent, color: ink, cursor: 'pointer', touchAction: 'none', filter: 'drop-shadow(0 2px 6px rgba(0,0,0,.3))' },
    children: jsx(Icon, { name: 'sparkle', size: 18 })
  })
}

const askSurface = { border: `1px solid ${C.line}`, borderRadius: C.rXl, background: C.pop, color: C.fg }
const askNote = { queued: 'askQueued', stopped: 'askStopped', failed: 'askFailed', undone: 'askUndone' }

/** One request with its reply; `row`: in the list of earlier ones. */
function AskEntry({ ctx, art, ask, row = false }) {
  const t = usePluginI18n(ID)
  const [busy, setBusy] = useState(false)
  const going = askGoing(ask)
  // Undo only where there is something to take back: a new version, or a type whose edits are not versions
  const undoable = !going && ask.state !== 'undone' && ask.mark && (LIVE_TYPES.has(art.type) || art.version !== ask.mark.version)
  const said = ask.state === 'undone' ? t('askUndone') : going ? askReply(ask.reply) : ask.reply || (askNote[ask.state] ? '' : t('askDone'))
  const list = useRef(null)
  useLayoutEffect(() => { if (going && list.current) list.current.scrollTop = list.current.scrollHeight }, [ask.reply])
  return jsxs('div', { 'data-ha-ask-entry': ask.state, style: { display: 'flex', flexDirection: 'column', gap: 6, minWidth: 0, ...(row ? { padding: '8px 0', borderTop: `1px solid ${C.hair}` } : {}) }, children: [
    jsx('div', { title: ask.words, style: { fontSize: 12, color: C.text3, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }, children: (ask.target ? `${ask.target.label} · ` : '') + ask.words }),
    said ? jsx('div', { ref: list, role: going ? undefined : 'status', style: { fontSize: 13, lineHeight: 1.45, whiteSpace: 'pre-wrap', overflowWrap: 'anywhere', maxHeight: row ? 80 : 160, overflowY: 'auto' }, children: said }) : null,
    ask.state !== 'undone' && ask.state !== 'done' && !going ? jsx('div', { role: 'status', style: { fontSize: 12, color: C.text2 }, children: t(askNote[ask.state]) }) : null,
    ask.left.length ? jsx('div', { style: { fontSize: 12, color: C.text2 }, children: t('askLeft', ask.left.join(', ')) }) : null,
    going || undoable ? jsxs('div', { style: { display: 'flex', alignItems: 'center', gap: 8, minHeight: 24 }, children: [
      going ? jsx('span', { role: 'status', style: { flex: 1, fontSize: 12, color: C.text2 }, children: ask.state === 'queued' ? t('askQueued') : `${t(ask.step || 'stepThink')}…` }) : null,
      ask.state === 'running' ? jsx(IconButton, { icon: 'stop', title: t('askStop'), onClick: () => stopAsk(ask), small: true }) : null,
      undoable ? jsx(IconButton, { icon: 'undo', label: t('undo'), title: t('undo'), disabled: busy, small: true, onClick: async () => { setBusy(true); await undoAsk(ctx, ask); setBusy(false) } }) : null
    ] }) : null
  ] })
}

function AskSend({ disabled, onClick }) {
  const t = usePluginI18n(ID)
  const ink = useAccentInk()
  return jsx('button', { type: 'button', 'aria-label': t('askSend'), title: t('askSend'), disabled, onClick, className: PILL,
    style: { width: 28, height: 28, flexShrink: 0, padding: 0, border: 0, display: 'flex', alignItems: 'center', justifyContent: 'center', background: C.accent, color: ink, cursor: disabled ? 'default' : 'pointer', opacity: disabled ? 0.5 : 1 },
    children: jsx(Icon, { name: 'send', size: 14 }) })
}

/** Ask Hermes over the artifact: the button of a free-form page, the composer (also a type's own Ask: hermes.askHere)
 *  and the card of the request under way, whichever way it was sent. */
function AskHermes({ ctx, art, stageRef, portRef, frameKey }) {
  const t = usePluginI18n(ID)
  useValue($asks)
  const box = useValue($askBox)
  const picking = useValue($picking)
  const pointing = useValue($pointing) && picking
  const button = useValue($askButton)
  const [earlier, setEarlier] = useState(false)
  const [busy, setBusy] = useState(false)
  const field = useRef(null)
  const asks = asksOf(art.id)
  const last = asks[asks.length - 1] || null
  const going = asks.find(askGoing) || null
  const open = box?.aid === art.id
  const card = going || (last && !last.seen ? last : null)
  const target = (open && box.target) || going?.target
  // what the server takes of a request (WISH_TEXT_MAX), with what a page says before the words (askMessage)
  const over = open ? charsOver(box.text, WISH_TEXT_MAX - (byOwnOp(art, box) && box.args.about ? `${box.args.about}: `.length : 0)) : 0
  const set = change => $askBox.set({ ...$askBox.get(), ...change })
  const close = () => { if ($pointing.get()) $picking.set(false); keepAskDraft(art.id, ''); $askBox.set(null); setEarlier(false); stageRef.current?.querySelector('[data-frame=shown] iframe')?.focus() }
  // Words not sent yet outlive a reload and another artifact shown: there when it is opened here again, never sent by themselves.
  useEffect(() => { if (open) keepAskDraft(art.id, box.text) }, [open && box.text])
  // Leaving the artifact closes its composer.
  useEffect(() => () => { if ($askBox.get()?.aid === art.id) $askBox.set(null) }, [art.id])
  // What the request is about is outlined on the page while it is written and while Hermes works on it.
  useEffect(() => { postToPage(portRef, 'ring', target?.selector ? { selector: target.selector, kept: target.kept, near: target.near } : null) }, [target?.selector, frameKey])
  useEffect(() => { if (open && !picking) field.current?.focus() }, [open, picking, box?.target])
  const send = async () => {
    const words = box.text.trim()
    if (!words || over || busy || going) return
    const gesture = navigator.userActivation?.isActive === true
    setBusy(true)
    askedEdit(art)
    let mode
    try { mode = await toChat(await askMessage(ctx, art, box, words), gesture, art, { words, target: box.target }) }
    catch (e) { return toast(errText(e), 'error') }
    finally { setBusy(false) }
    if (mode === 'none') return toast(t('notDelivered'), 'error')
    if (mode === 'draft') toast(t('drafted'))
    if ($askBox.get()?.aid === art.id) set({ text: '', target: null, data: null, args: null })
  }
  if (!open && !card) return art.type === 'page' && button && !picking ? jsx(AskButton, { ctx, stageRef, onOpen: () => openAsk(art.id) }) : null
  const cannot = !open || !box.text.trim() || over > 0 || busy || Boolean(going)
  const past = asks.filter(a => a !== card)
  // A page chose these: what the row above has no room for is written out under it.
  const along = open ? alongText({ part: box.target?.label.length > 24 ? box.target.label : undefined, element: box.target?.selector || undefined,
    ...(byOwnOp(art, box) ? askFields(art.type, box.args) : { data: box.data || undefined }) }) : ''
  return jsxs('div', {
    'data-ha-ask-panel': '',
    onKeyDown: e => { if (e.key === 'Escape' && !e.nativeEvent?.isComposing) { e.preventDefault(); e.stopPropagation(); if ($pointing.get() && $picking.get()) $picking.set(false); else close() } },
    style: { ...font, position: 'absolute', left: 0, right: 0, bottom: art.type === 'page' ? 16 : art.type === 'sheet' ? ASK_OVER_SHEET_BAR : ASK_OVER_BAR, margin: '0 auto', zIndex: 3, width: `min(${ASK_W}px, calc(100% - 32px))`, display: 'flex', flexDirection: 'column', gap: 8 },
    children: [
      open && earlier && past.length ? jsxs('div', { className: SHADOW, style: { ...askSurface, padding: '8px 12px 4px', maxHeight: 280, overflowY: 'auto' }, children: [
        jsxs('div', { style: { display: 'flex', alignItems: 'center', paddingBottom: 4 }, children: [
          jsx('div', { style: { flex: 1, fontSize: 12, fontWeight: 600 }, children: t('askEarlier') }),
          jsx(IconButton, { icon: 'trash', title: t('askClear'), small: true, onClick: () => { setAsks(art.id, asks.filter(askGoing)); setEarlier(false) } })
        ] }),
        ...past.slice().reverse().map(a => jsx(AskEntry, { ctx, art, ask: a, row: true }, a.id))
      ] }) : null,
      card ? jsxs('div', { className: SHADOW, style: { ...askSurface, position: 'relative', padding: '10px 36px 8px 12px' }, children: [
        jsx(AskEntry, { ctx, art, ask: card }, card.id),
        askGoing(card) ? null : jsx('div', { style: { position: 'absolute', top: 6, right: 6 }, children: jsx(IconButton, { icon: 'close', title: t('close'), small: true, onClick: () => updateAsk(card, { seen: true }) }) })
      ] }) : null,
      open ? jsxs('div', { className: SHADOW, style: { ...askSurface, padding: 6 }, children: [jsxs('div', { style: { display: 'flex', alignItems: 'center', gap: 6 }, children: [
        past.length ? jsx(IconButton, { icon: earlier ? 'chevron' : 'up', title: t('askEarlier'), pressed: earlier, small: true, onClick: () => setEarlier(!earlier) }) : null,
        box.target ? jsxs('span', { title: box.target.label, style: { display: 'inline-flex', alignItems: 'center', gap: 2, maxWidth: '40%', flexShrink: 0, paddingLeft: 8, height: 24, borderRadius: C.rSm, background: C.accentBg, fontSize: 12 }, children: [
          jsx('span', { style: { overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }, children: box.target.label }),
          jsx(IconButton, { icon: 'close', title: t('askTargetOff'), small: true, onClick: () => set({ target: null, data: null, args: null }) })
        ] }) : jsx('span', { style: { flexShrink: 0, padding: '0 4px 0 6px', fontSize: 12, color: C.text2 }, children: t('askHermes') }),
        jsx('input', {
          ref: field, type: 'text', value: box.text, 'aria-label': t('askHermes'),
          placeholder: t(box.target ? 'askAbout' : 'askChange'),
          onChange: e => set({ text: e.target.value }),
          onKeyDown: e => { if (e.key === 'Enter' && !e.nativeEvent?.isComposing) { e.preventDefault(); send() } },
          className: 'outline-none',
          style: { ...font, flex: 1, minWidth: 0, height: 30, border: 0, padding: '0 4px', background: 'transparent', color: C.fg, fontSize: 13 }
        }),
        jsx(IconButton, { icon: 'target', title: t('askPoint'), armed: pointing, small: true, onClick: () => { if (pointing) return $picking.set(false); shelveDraft(); $picking.set(false); $pointing.set(true); $picking.set(true) } }),
        jsx(AskSend, { disabled: cannot, onClick: send }),
        jsx(IconButton, { icon: 'close', title: t('close'), small: true, onClick: close })
      ] }), jsx(TooLong, { over, style: { padding: '0 8px 4px' } }), along ? jsx('div', { style: { padding: '0 8px 2px' }, children: jsx(AlsoSent, { text: along, height: 48 }) }) : null] }) : null
    ]
  })
}

function Viewer({ ctx, docked = false }) {
  const t = usePluginI18n(ID)
  useValue($list)
  useValue($selected)
  const shown = useValue($shown)
  const nonce = useValue($nonce)
  const page = useValue($page)
  const panel = useValue($panel)
  const stage = useRef(null)
  const presenting = useValue($presenting)
  const chat = useValue($chat)
  const expanded = useValue($dockPos) === 'center'
  const dockFloat = useValue($dockFloat)
  const picking = useValue($picking)
  const pressHeld = Boolean(useValue($pickHeld))
  const comments = useValue($comments)
  const pinsHidden = useValue($pinsHidden)
  const paper = useValue($paper)
  const shortcutsOpen = useValue($shortcutsOpen)
  const makings = useValue($makings)
  const [, setTick] = useState(0)
  const art = current()
  // Another artifact, or this one in another place: the comments are not opened here yet (panelMode).
  useEffect(() => { $panelHere.set(false) }, [art?.id, docked])
  // The frames this viewer holds (makeFrames): the one shown, and a new version loading out of sight.
  const fr = useRef(null)
  if (!fr.current) {
    fr.current = makeFrames({
      change: () => setTick(n => n + 1),
      report: (aid, kind, body) => hostReport(ctx, aid, kind, body),
      presenting: () => $presenting.get(),
      gone: rec => {
        sayLanded(ctx, rec)
        if (typingFrames.delete(rec.holder) && allUnsent(ctx)[rec.aid]?.[rec.holder]) saveUnsent(ctx, rec.aid, $list.get().find(a => a.id === rec.aid)?.title)
      },
      hold: ms => holdFrames(ms),
      held: framesHeld,
      // On screen now: its exports in our toolbar, comment mode and the pins (also re-sent on its hello).
      reveal: rec => {
        showChrome(rec)
        if (fromMaking === rec.aid) fromMaking = null
        $pickOn.set(false)
        postToPage(fr.current.view, 'comment-mode', commentMode())
        sendPins(fr.current.view)
        followDrafts(fr.current.view)
      }
    })
  }
  const F = fr.current
  const portRef = F.view // the shown frame's port
  // Its chat is making another artifact (the placeholder stays away while this one shows): the step line here.
  const making = art?.session && !$dockMaking.get() ? makings[art.session] || null : null
  // Comment mode and the pins reach the page whether or not the comments list is open.
  useEffect(() => { postToPage(portRef, 'comment-mode', commentMode()) }, [picking]) // $pickOn, $pickHeld: PickHold
  useEffect(() => sendPins(portRef), [comments, pinsHidden])
  useEffect(() => { $pinsHidden.set(false); $pinsGone.set([]); $shortcutsOpen.set(false) }, [art?.id]) // hidden pins are this artifact's, while it is open
  // Ctrl+/ (Cmd+/) here; pressed in the page its bridge says so ("shortcuts"). In a chat beside it is Hermes' own.
  useEffect(() => {
    const mine = () => {
      const a = document.activeElement
      return !a || a === document.body ? !docked : Boolean(stage.current?.closest(`[${CHAT_ROOT}]`)?.contains(a))
    }
    const offs = [stayOnShortcuts(CTX, mine), listen(CTX, window, 'keydown', e => {
      if (e.key !== '/' || !(e.ctrlKey || e.metaKey) || e.altKey || !mine()) return
      e.preventDefault()
      $shortcutsOpen.set(true)
    })]
    return () => offs.forEach(off => off?.())
  }, [docked])
  // Esc pressed here with none of the host's own controls focused, no menu of its own open and nothing picked: the
  // page's (its menu open while its frame never took the keys: V6l, a doc's Fonts on a doc just opened).
  useEffect(() => listen(CTX, window, 'keydown', e => {
    const a = document.activeElement
    if (e.key !== 'Escape' || e.defaultPrevented || $hostMenus.get() > 0 || $picking.get() || (a && a !== document.body && !stage.current?.contains(a))) return
    postToPage(portRef, 'key', { key: 'Escape' })
  }), [])
  // A new comment gone (saved, discarded, closed empty): the page stops following its element.
  useEffect(() => {
    let was = []
    const sync = () => {
      const now = [$draft.get(), ...$kept.get()].map(d => d?.k).filter(Boolean)
      for (const k of was) if (!now.includes(k)) postToPage(portRef, 'pick-follow', { on: false, k })
      was = now
    }
    const offs = [$draft.listen(sync), $kept.listen(sync)]
    return () => offs.forEach(off => off())
  }, [])
  // The host's tick (the wait for ready, the heartbeat) while this viewer is mounted; a deck that stops
  // presenting lets a version that came meanwhile in.
  useEffect(() => {
    // Clipping by the app's own panes (a background tab, a scrolled-away tile) is the observer's to see.
    const io = { seen: false, visible: true }
    let obs = null
    try {
      if (typeof IntersectionObserver === 'function' && stage.current) {
        obs = new IntersectionObserver(es => { const x = es[es.length - 1]; io.seen = true; io.visible = Boolean(x?.isIntersecting) })
        obs.observe(stage.current)
      }
    } catch {}
    const off = every(ctx, () => F.tick(inSightOf(stage.current, io)), TICK_MS)
    const offPresent = $presenting.listen(on => F.presenting(on))
    return () => {
      typeof off === 'function' ? off() : clearInterval(off)
      obs?.disconnect()
      offPresent()
      F.dispose()
    }
  }, [])
  // The artifact's view context and full screen belong to the viewer, not to one of its frames.
  useEffect(() => {
    if (!art) return undefined
    const aid = art.id
    return () => {
      const session = viewSessions.get(aid)
      if (session) {
        viewSessions.delete(aid)
        ctx.rest(`/artifacts/${enc(aid)}/op`, { method: 'POST', body: { op: 'view', args: { session, closed: true } } }).catch(() => {})
      }
      if ($presenting.get()) $presenting.set(false)
    }
  }, [art?.id])

  // Words an earlier window could not save any more: saved first, so that the page opens with them.
  const opened = useRef({ id: null, waits: false })
  if (art && opened.current.id !== art.id) opened.current = { id: art.id, waits: Boolean(allUnsent(ctx)[art.id]) }
  const waits = opened.current.waits
  useEffect(() => {
    if (!art || !waits) return
    const now = opened.current
    Promise.race([saveUnsent(ctx, art.id, art.title).catch(() => {}), new Promise(r => setTimeout(r, UNSENT_WAIT_MS))]).then(() => { now.waits = false; setTick(n => n + 1) })
  }, [art?.id, waits])

  const v = art ? (shown ?? art.version) : null
  // The version the frame holds: a newer one its own page saved (autosave, an edit) is shown already,
  // so the frame stays; any other change loads the frame again.
  // A frame showing an older version (Versions) is never kept: back on the latest it loads again.
  const held = useRef(null)
  const own = art && keepFrame.get(art.id)
  // While the person edits in the frame on screen, that one stays, whatever came: the newest loads when they finish.
  const onScreen = useRef(null)
  if (held.current && held.current.key === F.shown?.key) onScreen.current = held.current
  const edited = art && shown === null && F.shown?.editing && F.shown.aid === art.id ? onScreen.current : null
  held.current = edited || (art ? frameFor(held.current, art, shown, nonce, page, own, F.shown?.key) : null)
  const { v: fv, key } = held.current || { v: null, key: null }
  const newer = Boolean(edited) && fv !== v && !own?.has(v)
  // The keyboard gone elsewhere in Hermes (a chat, say) ends the edit too; another program in front does not.
  useEffect(() => {
    if (!newer) return undefined
    const left = () => {
      const a = document.activeElement
      if (a && a !== document.body && a.tagName !== 'IFRAME') postToPage(portRef, 'finish', null)
    }
    left()
    return listen(CTX, window, 'focusin', left)
  }, [newer])
  useEffect(() => {
    if (!art || waits) return
    // Another artifact, or a live type (its frame is the live doc itself): at once. A new version of the
    // same one loads out of sight first.
    const rec = F.want(key, fv, art.id, LIVE_TYPES.has(art.type) ? 'now' : 'swap')
    if (!rec) return
    // A version's HTML never changes: only Reload fetches it again; opening it again, or the same version
    // shown again, uses the cache. A live type's first paint carries its live state: always fetched.
    if (reloadAsked.delete(art.id) || LIVE_TYPES.has(art.type)) dropHtml(art.id)
    fetchHtml(ctx, art.id, fv, { page, stamp: htmlStamp(art) })
      .then(u => F.setSrc(rec, u))
      .catch(err => F.setErr(rec, errText(err)))
  }, [key, waits])
  // The page saved a newer version and keeps its frame (keepFrame): its reports go under that version now.
  useEffect(() => { if (art && fv !== v && !newer) F.advance(key, v) }, [key, v, newer])

  if (!art) return null
  const band = F.band
  const older = shown !== null && !LIVE_TYPES.has(art.type)
  const versionState = F.shown?.key === key ? 'shown' : band?.kind === 'failed' ? 'failed' : 'loading'
  // Back to current: the older version's frame stays on screen, still only to look at, until the current one is there.
  const leavingOlder = !older && versionState === 'loading' && Boolean(F.shown?.key.endsWith(OLD_VERSION_KEY))
  const viewOnly = older ? versionState !== 'shown' : leavingOlder
  // The header names the version on screen when a newer one did not load, or an older one is not there (yet).
  const hv = band?.kind === 'failed' && band.old != null ? band.old : (viewOnly || newer) && F.shown ? F.shown.v : v
  return jsxs('div', {
    [CHAT_ROOT]: '',
    style: { display: 'flex', flexDirection: 'column', height: '100%', minHeight: 0 },
    children: [
      jsx(Header, { ctx, art, v: hv, portRef, docked, newer }),
      making ? jsx(MakingLine, { ctx, m: making, band: true }) : null,
      jsx(FrameBand, { F }),
      older ? jsx(VersionBar, { ctx, art, v: shown, state: versionState }) : null,
      jsxs('div', {
        style: VIEW_ROW,
        children: [
          jsxs('div', {
            ref: stage,
            style: VIEW_FILL,
            children: [
              // Never moved, only added and removed: the key is the frame's own.
              jsx(Fragment, { children: F.list().map(rec => jsx(Frame, { ctx, art, rec, F, presenting, viewOnly }, `f${rec.id}`)) }),
              // Nothing drawn yet (a first load, wherever it opens: the page, the pane beside a chat): the being-made
              // outline it came from, else "Loading", over the frame until its page says ready (or gives up: its
              // outcome, an error, an older bridge without a ready). Never the frame's own blank while it boots.
              F.shown && (F.shown.ready || F.shown.legacy || F.shown.outcome || F.shown.err)
                ? null
                : jsx('div', {
                    style: { position: 'absolute', inset: 0, zIndex: 1, display: 'flex', background: C.bg },
                    children: fromMaking === art.id
                      ? jsx(MakingSkeleton, { type: art.type })
                      // While a press is held, PickHold's turning ring at the point pressed says it: no second
                      // "Loading…" by it (V6i N5: read as the ring's own label, off its centre)
                      : jsx('div', { style: { flex: 1, display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: 13, color: C.text3 }, children: pressHeld ? null : t('loading') })
                  }),
              paper ? jsx('div', { role: 'status', style: { position: 'absolute', inset: 0, zIndex: 4, display: 'flex', alignItems: 'center', justifyContent: 'center', background: C.bg, fontSize: 13, color: C.text3 }, children: t('pdfMaking') }) : null,
              jsx(PickHold, { F, stageRef: stage, portRef }),
              jsx(MenuCover, {}),
              jsx(CommentPopover, { ctx, art, stageRef: stage, portRef }),
              older ? null : jsx(AskHermes, { ctx, art, stageRef: stage, portRef, frameKey: F.shown?.ready ? F.shown.key : null }),
              jsx(ConfirmSend, {}),
              shortcutsOpen ? jsx(ShortcutsDialog, { ctx, onClose: () => $shortcutsOpen.set(false) }) : null,
              // The artifact's chat floating over it: Pop out chat on the full page, or the tile over the chat in
              // the popup layout. Under the header and its bands (it lives in the stage), never mounted closed.
              !docked && chat === 'float'
                ? jsx(FloatingChat, { ctx, art, onClose: () => $chat.set('off'), onDock: () => pageDocked(ctx, art) }, art.id)
                : docked && expanded && dockFloat
                  ? jsx(FloatingChat, { ctx, art, onClose: () => (setPop('tile', false), $dockFloat.set(false)), onDock: () => chatDocked(ctx) }, art.id)
                  : null
            ]
          }),
          panel ? jsx(CommentsPanel, { ctx, art, portRef }) : null
        ]
      })
    ]
  })
}

/** The plugin's own toast, for a Desktop without host.notify: a popover of the theme (its elevated surface, line,
 *  radius and shadow, as the menus and dialogs here), over a dialog. */
function Toast() {
  const msg = useValue($toast)
  if (!msg) return null
  return jsx('div', {
    role: 'status',
    style: { ...font, position: 'absolute', left: '50%', bottom: 48, transform: 'translateX(-50%)', zIndex: 40, maxWidth: 'calc(100% - 32px)',
      padding: '8px 14px', borderRadius: C.rLg, border: `1px solid ${C.line}`, background: C.pop, color: C.fg, fontSize: 13, boxShadow: C.shadowPop },
    children: msg
  })
}

/** The "back" twin of the Session files link, floating over the built-in view in the same spot. */
function FloatingBack() {
  const t = usePluginI18n(ID)
  const spot = useValue($backSpot)
  return jsx(FloatingFooter, { label: `← ${t('back')}`, spot, onClick: () => host.navigate(PAGE) })
}

function Page({ ctx }) {
  const t = usePluginI18n(ID)
  hostLang = /^[a-z]{2}(-[A-Za-z]{2})?$/.test(t('lang')) ? t('lang') : 'en'
  T = t
  const pageRef = useRef(null)
  const sel = useValue($selected)
  const list = useValue($list)
  const [unlisted, setUnlisted] = useState(null) // {id, gone}: the route's artifact while the list lacks it; gone once the list was asked again
  useEffect(() => {
    refresh(ctx)
    if (dockClose) {
      closeDock()
      $chat.set('off')
    }
    // What the page shows follows its route (routeArtifact): an artifact only when the route names it, else
    // the gallery, also when the tile beside a chat had one selected a moment ago. On every route change
    // (back, a link, the sidebar row again while an artifact shows), not only on arrival.
    const fromRoute = () => {
      const id = routeArtifact()
      if (id === undefined) return // leaving the page
      const listed = () => $list.get().some(a => a.id === id)
      setUnlisted(id && !listed() ? { id, gone: false } : null)
      if (id && !listed()) {
        refresh(ctx).then(() => {
          if (routeArtifact() !== id) return
          if (!listed()) {
            if (listedOnce && !$error.get()) $selected.set(null)
            return setUnlisted({ id, gone: true })
          }
          setUnlisted(null)
          if ($selected.get() !== id) openArtifact(ctx, id) // made after a list that was on its way, which closed it (loadList)
        })
      }
      if (id) {
        if (id !== $selected.get()) openArtifact(ctx, id)
        const part = routePart()
        if (part) $goto.set({ id, part })
        if ($chat.get() !== 'split') $chat.set('off') // the full page opens with no chat over it
      }
      else if ($selected.get()) {
        closeArtifact()
        refresh(ctx) // the list does not poll while an artifact is open: the gallery gets it fresh
      }
    }
    fromRoute()
    return onRouteChange(ctx, fromRoute)
  }, [])
  const missing = !sel && unlisted && !list.some(a => a.id === unlisted.id) // never the gallery in its place
  return jsxs('div', {
    ref: pageRef,
    style: { position: 'relative', height: '100%', minHeight: 0, background: C.bg },
    children: [
      missing && unlisted.gone
        ? jsxs('div', { role: 'status', style: { height: '100%', display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', gap: 12, fontSize: 13, color: C.text2 }, children: [
          jsx('div', { children: t('cardGone') }),
          jsx(IconButton, { icon: 'back', label: t('back'), title: t('back'), onClick: () => host.navigate(PAGE) })
        ] })
        : sel ? jsx(Viewer, { ctx })
          : missing ? jsx('div', { role: 'status', style: { height: '100%', display: 'flex', alignItems: 'center', justifyContent: 'center', color: C.text3 }, children: '…' })
            : jsx(Gallery, { ctx, pageRef }),
      jsx(Toast, {})
    ]
  })
}

// ---------------------------------------------------------------- entry

/** Plain #/artifacts (sidebar row, keybind, palette) -> our page. #/artifacts?from=... stays: that is
 *  the built-in view opened from our link. */
let syncBack = () => {}

function redirectCore() {
  const h = window.location.hash
  if (h === `#${CORE}` || (h.startsWith(`#${CORE}?`) && h !== `#${CORE_KEEP}`)) window.location.replace(`#${PAGE}`)
  syncBack(window.location.hash === `#${CORE_KEEP}`)
}

export default {
  id: ID,
  name: 'Artifacts',
  description: 'Replaces the built-in Artifacts page with agent-published, versioned artifacts (pages, dashboards, slides, docs).',
  register(ctx) {
    CTX = ctx
    // The UI in the app's language (display.language); a language without a bundle, and every message to
    // Hermes (left out of the other bundles), fall back to `en`.
    ctx.i18n.register(STRINGS)
    let freeWindowLock = () => {}
    const windowLockEnd = new Promise(done => { freeWindowLock = done })
    navigator.locks?.request?.(WINDOW_LOCK + WINDOW_ID, () => windowLockEnd).catch(() => {})
    ctx.register({ id: 'page', area: ROUTES_AREA, title: 'Artifacts', data: { path: PAGE }, render: () => jsx(Page, { ctx }) })

    // Sidebar: swap the built-in Artifacts row for ours in the same slot, so it lights up on our page.
    ctx.register({ id: 'nav', area: SIDEBAR_NAV_AREA, data: { path: PAGE, label: 'Artifacts', codicon: 'files', tier: 'advanced' } })
    ctx.register({
      id: 'nav-prefs',
      area: SIDEBAR_NAV_PREFS_AREA,
      order: 1000,
      data: { hide: ['artifacts'], order: ['new-session', 'capabilities', 'messaging', `${ID}:nav`, 'cron'] }
    })
    closedIn.clear()
    $chatMode.set(ctx.storage.get('chatMode') === 'expanded' ? 'expanded' : 'docked')
    $singleKeys.set(ctx.storage.get('singleKeys') !== false)
    const po = ctx.storage.get('popOpen')
    popOpen.tile = Boolean(po?.tile)
    const savedClosed = ctx.storage.get('closedIn')
    if (Array.isArray(savedClosed)) savedClosed.forEach(s => typeof s === 'string' && closedIn.add(s))
    const stopTool = watchChatArtifactTool(ctx)
    const stopAsks = watchAsks(ctx)
    const stopRun = watchRun()
    const stopFocus = watchPressFocus(ctx)
    const offTile = [$selected, $list, $dockMaking, $makings].map(a => a.listen(() => syncTileTitle(ctx)))
    // The card in the transcript, where this Hermes Desktop has the directive area.
    ctx.register({ id: 'chat-card', area: SDK.TRANSCRIPT_DIRECTIVE_AREA || 'transcript.directives',
      data: { name: 'artifact', render: ({ attrs }) => jsx(ChatArtifactCard, { ctx, attrs }) } })
    if (SDK.SESSION_ROW_AREAS?.leading) {
      ctx.register({ id: 'pin-mark', area: SDK.SESSION_ROW_AREAS.leading, data: { render: ({ sessionId }) => jsx(PinMark, { ctx, sessionId }) } })
    }

    for (const [key, atomRef, ok] of [
      ['sort', $sort, SORTS],
      ['layout', $layout, ['grid', 'list']]
    ]) {
      const v = ctx.storage.get(key)
      if (ok.includes(v)) atomRef.set(v)
    }

    // Floating back button on the built-in view opened from our link, registered only while it shows.
    const saved = ctx.storage.get('backSpot')
    if (saved && typeof saved.left === 'number') $backSpot.set(saved)
    let disposeBack = null
    syncBack = show => {
      if (show === Boolean(disposeBack)) return
      if (!show) {
        disposeBack()
        disposeBack = null
        return
      }
      disposeBack = ctx.register({ id: 'back', area: STATUSBAR_AREAS.left, order: 9999, render: () => jsx(FloatingBack, {}) })
    }

    // The app router uses history.pushState (no hashchange): listen on the Navigation API too.
    const nav = window.navigation
    // A host without scoped listeners leaves a reloaded copy's listeners in place: the window key finds them.
    const KEY = ctx.addEventListener ? null : '__hermesArtifactsRedirect'
    const prev = KEY && window[KEY]
    if (prev) {
      nav?.removeEventListener?.('currententrychange', prev)
      window.removeEventListener('hashchange', prev)
    }
    if (KEY) window[KEY] = redirectCore
    const offs = [listen(ctx, window, 'hashchange', redirectCore), listen(ctx, window, 'resize', () => fitDock(ctx)),
      // The window reloads: words still being typed in a page are saved while it lasts.
      listen(ctx, window, 'message', giveDocument), listen(ctx, window, 'beforeunload', () => FRAME_SETS.forEach(F => postToPage(F.view, 'finish', null)))]
    offs.push(nav?.addEventListener ? listen(ctx, nav, 'currententrychange', redirectCore) : every(ctx, redirectCore, 250))
    redirectCore()

    ctx.onEvent(`plugin.${ID}.open`, async ev => {
      const p = payloadOf(ev)
      // A publish names its chat: the artifact beside that chat when it is in front (else when it comes).
      if (p.id && p.session) return handover(ctx, p)
      // ha_open, or an older backend: the full page.
      await refresh(ctx)
      if (editedHere(p.id)) return // on screen already: moved to the page, its frame would go and the typing with it
      if (p.id) openArtifact(ctx, p.id)
      host.navigate(pageHash(p.id))
    })
    ctx.onEvent(`plugin.${ID}.making`, ev => onMaking(ctx, payloadOf(ev)))
    for (const type of ['tool.generating', 'tool.start', 'tool.complete']) ctx.onEvent(type, ev => onTool(ctx, ev))
    // A compressed chat goes on under a new session id; the backend moved its artifacts with it.
    ctx.onEvent(`plugin.${ID}.moved`, ev => {
      const { old, new: now } = payloadOf(ev)
      if (!old || !now) return
      if (closedIn.has(old)) { markClosed(old, false); markClosed(now, true) }
      const m = $makings.get()[old]
      if (m) { setMaking(old, null); setMaking(now, { ...m, session: now }) }
      if ($dockMaking.get() === old) $dockMaking.set(now)
      refresh(ctx)
    })
    // Leaving full screen (Esc, F11) ends the presentation in the page too (over its bridge port).
    offs.push(listen(ctx, document, 'fullscreenchange', () => {
      if (!document.fullscreenElement && $presenting.get()) {
        $presenting.set(false)
        presentExit.forEach(fn => fn())
      }
    }))
    ctx.onEvent(`plugin.${ID}.reply`, ev => replyWaiters.get(payloadOf(ev).request)?.())
    ctx.onEvent(`plugin.${ID}.comments`, () => loadComments(ctx))
    // Hermes changed a doc, a sheet or a board: its frame reads it again, its "Updated" follows (sawEdit).
    ctx.onEvent(`plugin.${ID}.doc`, ev => { const p = payloadOf(ev); sawEdit(p.id); docListeners.forEach(fn => fn(p.id)) })
    ctx.onEvent(`plugin.${ID}.sheet`, ev => { const p = payloadOf(ev); sawEdit(p.id); if (p.moved) reloadPins(ctx, p.id); sheetListeners.forEach(fn => fn(p.id, { sheet: p.sheet, rev: p.rev })) })
    ctx.onEvent(`plugin.${ID}.board`, ev => { const p = payloadOf(ev); sawEdit(p.id); boardListeners.forEach(fn => fn(p.id, { rev: p.rev })) })
    ctx.onEvent(`plugin.${ID}.deleted`, () => refresh(ctx))
    // The pinned rows in the sidebar come from the list: load it at start (retrying until the backend
    // answers), not only when the Artifacts page is opened.
    refresh(ctx)
    // The gallery polls (another Desktop, the agent in a chat not in front); an artifact open on the page does
    // not: what changes it arrives as events (a publish's `open`, `doc`/`sheet`/`board`, `comments`,
    // `deleted`), as beside a chat, where nothing polls. Back on the gallery the list loads at once (Page).
    offs.push(every(ctx, () => {
      if (routeArtifact() === null || !listedOnce) refresh(ctx)
    }, 5000))

    // What register started that the host does not track (store listeners, the theme's MutationObserver,
    // the run watcher, the window key) stops when the plugin is disabled or reloaded: the SDK runs this
    // through ctx.onDispose (a value register returns is ignored by the loader). Returned too, for a host
    // without onDispose and for the tests. (The tile beside a chat is Hermes': it drops a tile no plugin
    // registers when it hydrates the layout.)
    let disposed = false
    const dispose = () => {
      if (disposed) return
      disposed = true
      for (const fn of [stopTool, stopAsks, stopRun, stopFocus, ...offTile, ...offs, unwatchTheme, () => syncBack(false)]) {
        try { fn?.() } catch {}
      }
      freeWindowLock()
      if (KEY && window[KEY] === redirectCore) delete window[KEY]
      syncBack = () => {}
      clearTimeout(holdTimer)
      seenEdits.clear()
      clock.stop() // the gallery's ages (unmounted with it already; a host that keeps it gets none)
      if (CTX === ctx) CTX = null
    }
    if (typeof ctx.onDispose === 'function') ctx.onDispose(dispose)
    return dispose
  }
}
