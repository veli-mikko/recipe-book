import { useEffect, useState } from 'react';
import { listRecipes, onChange } from './db.js';

export function useRecipes() {
  const [recipes, setRecipes] = useState(null);
  useEffect(() => {
    const load = () => listRecipes().then(setRecipes);
    load();
    return onChange(load);
  }, []);
  return recipes;
}
