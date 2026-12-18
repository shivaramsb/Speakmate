import * as WebBrowser from 'expo-web-browser';

/** Opens a web page inside the app (in-app browser on phones, new tab on web). */
export function openLink(url: string) {
  WebBrowser.openBrowserAsync(url).catch(() => {
    // Ignore: nothing useful to show if the browser can't open.
  });
}
