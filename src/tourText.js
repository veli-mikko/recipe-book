// Texts and storage for the spotlight tour (quick guided tour of the recipe list).
// Kept in their own file, like the welcome page texts, so they do not clash with
// other changes to the main dictionary.
export const tourText = {
  fi: {
    menuLink: 'Esittelykierros',
    next: 'Seuraava',
    prev: 'Edellinen',
    done: 'Valmis',
    skip: 'Ohita',
    progress: '{{current}} / {{total}}',
    searchTitle: 'Hae ja suodata',
    searchText:
      'Kirjoita hakuun reseptin nimi, ainesosa tai tagi. Alla olevilla painikkeilla näet vain suosikit tai tietyn tagin reseptit.',
    sortTitle: 'Järjestä lista',
    sortText:
      'Valitse aakkosjärjestys tai järjestys sen mukaan, milloin reseptin viimeksi avasit. ”Vanhimmat avaukset ensin” auttaa vaihtelemaan ruokia.',
    addTitle: 'Lisää resepti',
    addText:
      'Paina +, kun haluat lisätä reseptin. Voit kirjoittaa sen itse, tallentaa kuvakaappauksia tai tuoda reseptin suoraan verkkosivun linkistä.',
    recipeTitle: 'Avaa resepti',
    recipeText:
      'Napauta reseptiä nähdäksesi ainekset, ohjeet ja muunnelmat (esimerkiksi Pizza > Margarita). Reseptin sisältä voit myös lisätä ainekset ostoslistalle 🛒.',
    recipeTextEmpty:
      'Kun olet lisännyt reseptejä, ne näkyvät tässä. Reseptin sisältä näet muunnelmat (esimerkiksi Pizza > Margarita) ja voit lisätä ainekset ostoslistalle 🛒.',
    menuTitle: 'Valikko',
    menuText:
      'Valikosta löydät linkistä tuonnin, kielen vaihdon sekä asetukset ja varmuuskopion. Tee varmuuskopio usein, koska reseptit ovat vain tällä laitteella. Voit katsoa tämän kierroksen uudelleen valikon kohdasta ”Esittelykierros”.',
  },
  en: {
    menuLink: 'Quick tour',
    next: 'Next',
    prev: 'Back',
    done: 'Done',
    skip: 'Skip',
    progress: '{{current}} of {{total}}',
    searchTitle: 'Search and filter',
    searchText:
      'Type a recipe name, an ingredient or a tag in the search box. Use the buttons below it to show only your favourites or recipes with a certain tag.',
    sortTitle: 'Sort the list',
    sortText:
      'Choose A to Z, or sort by when you last opened each recipe. “Oldest openings first” helps you vary your meals.',
    addTitle: 'Add a recipe',
    addText:
      'Tap + to add a recipe. You can type it yourself, save screenshots, or import it straight from a web page link.',
    recipeTitle: 'Open a recipe',
    recipeText:
      'Tap a recipe to see its ingredients, steps and variations (for example Pizza > Margherita). Inside a recipe you can also add the ingredients to a shopping list 🛒.',
    recipeTextEmpty:
      'Your recipes will appear here once you add them. Inside a recipe you can see its variations (for example Pizza > Margherita) and add the ingredients to a shopping list 🛒.',
    menuTitle: 'Menu',
    menuText:
      'The menu has import from a link, the language choice, and settings with backup. Back up often, because your recipes are only on this device. You can watch this tour again from “Quick tour” in the menu.',
  },
};

// Set when a new user finishes the welcome page, so the tour starts on the recipe list.
// Existing users are not interrupted; they can start the tour from the menu.
const KEY = 'tourPending';
export const tourPending = () => {
  try {
    return localStorage.getItem(KEY) === '1';
  } catch {
    return false;
  }
};
export const setTourPending = (on) => {
  try {
    if (on) localStorage.setItem(KEY, '1');
    else localStorage.removeItem(KEY);
  } catch {
    /* ignore */
  }
};

// The steps, in order. A step whose element is not on the screen is left out,
// except the recipe step, which is shown in the middle of the screen with other text.
export function tourSteps(w, doc = document) {
  const has = (sel) => !!doc.querySelector(sel);
  const steps = [];
  if (has('[data-tour="search"]')) steps.push({ element: '[data-tour="search"]', title: w.searchTitle, text: w.searchText });
  if (has('[data-tour="sort"]')) steps.push({ element: '[data-tour="sort"]', title: w.sortTitle, text: w.sortText });
  if (has('[data-tour="add"]')) steps.push({ element: '[data-tour="add"]', title: w.addTitle, text: w.addText });
  if (has('[data-tour="recipe"]')) steps.push({ element: '[data-tour="recipe"]', title: w.recipeTitle, text: w.recipeText });
  else steps.push({ title: w.recipeTitle, text: w.recipeTextEmpty });
  if (has('[data-tour="menu"]')) steps.push({ element: '[data-tour="menu"]', title: w.menuTitle, text: w.menuText });
  return steps;
}
