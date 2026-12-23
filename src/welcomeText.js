// Texts for the welcome page. Kept in their own file (not in i18n.jsx) so this
// feature does not clash with other changes to the main dictionary.
export const welcomeText = {
  fi: {
    menuLink: 'Tietoa sovelluksesta',
    title: 'Tervetuloa Kokkivihkoon',
    intro: 'Kokkivihko on oma reseptivihkosi puhelimessa. Voit tallentaa reseptejä kirjoittamalla, linkistä tai kuvakaappauksista.',
    ownTitle: 'Sovellus ei omista reseptejä',
    ownText:
      'Kokkivihko ei omista yhtään reseptiä eikä julkaise niitä. Tallentamasi reseptit ovat vain omaan käyttöösi. Verkkosivujen ja kirjojen reseptien oikeudet kuuluvat niiden tekijöille. Siksi linkistä tuotuun reseptiin tallentuu linkki alkuperäiseen lähteeseen, ja muihin resepteihin voit kirjoittaa lähteen itse.',
    deviceTitle: 'Reseptit ovat omalla laitteellasi',
    deviceText:
      'Reseptisi ja kuvasi tallentuvat tämän laitteen selaimeen. Ne siirtyvät muualle vain, jos yhdistät asetuksissa oman Google Drivesi tai jaat ne itse. Kun tuot reseptin linkistä, sivu ja sen kuva haetaan apupalvelimen (Cloudflare) kautta.',
    // At the old address, which has no Google Drive sign-in.
    deviceTextOld:
      'Reseptisi ja kuvasi tallentuvat vain tämän laitteen selaimeen. Niitä ei lähetetä mihinkään palvelimelle, eikä kukaan muu näe niitä. Ainoa poikkeus: kun tuot reseptin linkistä, sivu ja sen kuva haetaan apupalvelimen (Cloudflare) kautta.',
    privacy: 'Tietosuojaseloste',
    backupTitle: 'Varmuuskopioi usein',
    backupText:
      'Jos tiedot ovat vain tällä laitteella, ne voivat kadota, jos puhelin hajoaa tai häviää, selaimen tiedot tyhjennetään tai sovellus poistetaan. Tee varmuuskopio usein ja tallenna tiedosto turvaan, esimerkiksi pilvipalveluun tai sähköpostiin. Varmuuskopiolla saat reseptit myös uuteen puhelimeen.',
    start: 'Selvä, aloitetaan',
    toBackup: 'Siirry varmuuskopiointiin',
    back: 'Takaisin resepteihin',
    later: 'Löydät tämän sivun myöhemmin valikosta kohdasta ”Tietoa sovelluksesta”.',
  },
  en: {
    menuLink: 'About this app',
    title: 'Welcome to Kokkivihko',
    intro: 'Kokkivihko is your own recipe notebook on your phone. You can save recipes by typing them, from a link, or from screenshots.',
    ownTitle: 'The app does not own any recipes',
    ownText:
      'Kokkivihko does not own any recipes and does not publish them. The recipes you save are for your personal use only. Recipes from websites and books belong to their authors. That is why a recipe imported from a link keeps a link to the original source, and for other recipes you can write the source yourself.',
    deviceTitle: 'Your recipes are on your own device',
    deviceText:
      'Your recipes and pictures are stored in this device’s browser. They go elsewhere only if you connect your own Google Drive in the settings or share them yourself. When you import a recipe from a link, the page and its picture are fetched through a helper server (Cloudflare).',
    deviceTextOld:
      'Your recipes and pictures are stored only in this device’s browser. They are not sent to any server, and nobody else can see them. The only exception: when you import a recipe from a link, the page and its picture are fetched through a helper server (Cloudflare).',
    privacy: 'Privacy notice',
    backupTitle: 'Back up often',
    backupText:
      'If your data is only on this device, it can be lost if your phone breaks or is lost, the browser data is cleared, or the app is removed. Make a backup often and keep the file somewhere safe, such as cloud storage or email. A backup also lets you move your recipes to a new phone.',
    start: 'Got it, let’s start',
    toBackup: 'Go to backup',
    back: 'Back to recipes',
    later: 'You can find this page later in the menu under “About this app”.',
  },
};

const KEY = 'welcomeSeen';
export const welcomeSeen = () => {
  try {
    return localStorage.getItem(KEY) === '1';
  } catch {
    return true; // storage blocked: do not trap the user on the welcome page
  }
};
export const markWelcomeSeen = () => {
  try {
    localStorage.setItem(KEY, '1');
  } catch {
    /* ignore */
  }
};
