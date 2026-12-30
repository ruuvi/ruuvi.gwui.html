# Wizard navigation

## How a page opens

After authentication and the settings fetch, [`Navigation.openWizard()`](../src/navigation.mjs)
opens Welcome. [`WindowLocation`](../src/window_location.mjs) uses `replaceState`
for entry and `pushState` for a new wizard step. Both keep the current document
loaded. Neither fires `popstate`, so the code displays the destination explicitly.
Each entry records its fragment and the ID of the wizard run that created it.
The ID starts with the browser's Unix time in seconds, followed by three random
32-bit words to distinguish runs that begin in the same second.
An initial URL ending in `#page-welcome` still needs a fresh ID and its first render.

Browser Back and Forward use `popstate` to display entries from the current run.
Reloading the document starts a new run. If the browser selects an older entry
or the user enters a different fragment directly, the wizard restores the visible
page's URL without running page handlers. This matters because opening Scanning
with a saved filter sends settings to the Gateway.

The wizard's Back button calls `history.back()`. When the section changes, the
old controller receives `onHide` and the new one receives `onShow` once.
Opening help keeps the underlying section active. SSL storage has its own
section. Back from Finish returns to the existing final entry without saving again.

Use the navigation methods for new steps. A redirect to another document, such
as the previous URL returned by the Gateway after login, still uses the browser's
location API.

## Diagnosing repeated startup

On the configuration hotspot, a normal session loads the document and bundle,
checks `/auth` and fetches `/ruuvi.json` once. Welcome starts an immediate
`/status.json` request. Subsequent polls keep the configuration session alive.
Repeated requests for the document, bundle and authentication together indicate
that the wizard is starting over.

In [issue #478](https://github.com/ruuvi/ruuvi.gwui.html/issues/478), an iPhone 13
Pro Max running iOS 27.2.1 and Safari 27.2 repeatedly loaded Welcome without a tap.
The Gateway recorded 13 requests each for `/` and `/bundle.js` and 12 each for
`/auth`, `/ruuvi.json` and `/status.json`. The next document request arrived
within 95 ms of the first status request, six times before it and six times after.
The timing points to wizard entry. It cannot establish what triggered Safari
to reload.

The previous startup path called `location.replace('#page-welcome')`.
The [navigation test suite](../tests/browser/navigation.test.js) uses Chrome's
Navigation API to simulate one reload of `/` on direct fragment navigation.
History traversal can also fire `hashchange`, so the simulation excludes Back
and Forward. It checks that startup runs once from both `/` and `/#page-welcome`
and that polling continues through Internet Connection, Back and Forward.
Confirming the result on Safari requires the affected device.

## Checking a device

1. Record the Web UI revision and browser version. Start with a configured
   Gateway receiving fresh readings over Ethernet. Briefly press **CONFIGURE**
   and join its hotspot. Use one client and one wizard window at a time.
2. On the iPhone 13 Pro Max, open `http://10.10.0.1/` manually in Safari.
   For comparison, use the automatic portal on the iPhone XS and open the
   same URL directly in Chrome on Ubuntu.
3. Keep Welcome in the foreground for at least 65 seconds. Check that the
   screen stays visible and the button remains enabled. If a request trace
   is available, check for one startup sequence and continuing status polls.
4. Tap **Let's get started!** once. Expect **Internet Connection**. Use the
   wizard's Back button to return to Welcome. Where browser controls are
   available, try Forward and Back. Stop here to avoid changing the connection.
5. Close the wizard and disconnect. Check that the hotspot stops about a minute
   after the last status request and that fresh Ethernet readings resume before
   testing the next client.
