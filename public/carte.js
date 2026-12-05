/* =========================================================
   LA GALERIE — LA CARTE (le seul fichier à modifier pour changer le menu)

   - Changer un prix : modifier le texte entre guillemets après prix.
   - Ajouter un plat : copier une ligne { plat: …, prix: … }, la coller en dessous, changer le texte.
   - Supprimer un plat : effacer sa ligne.
   - detail est facultatif (petite ligne sous le nom du plat).
   - cache: true sur un plat le retire de la carte sans l’effacer (plat épuisé ce soir).
   - Ajouter une rubrique : copier un bloc { titre: …, plats: [ … ] } en entier.
   La planche de surf s'allonge ou raccourcit toute seule selon la longueur de la carte.
   Attention aux virgules en fin de ligne et aux apostrophes : écrire l’ (apostrophe courbe) ou \'.
   ========================================================= */
window.CARTE = {
  titre: 'La Carte',
  sousTitre: 'Veggie · A.R.T. · Food · Montalivet',

  rubriques: [
    { titre: 'Smoothies', note: '50 cl', plats: [
      { plat: 'Henalu', prix: '5,00 €', detail: 'Orange + pêche + ananas + fraise' },
      { plat: 'Da Bomb', prix: '5,00 €', detail: 'Orange + citron + gingembre' },
      { plat: 'Banco Banco', prix: '5,00 €', detail: 'Pastèque + pomme + citron' },
      { plat: 'Juice of the Day', prix: '5,00 €', detail: 'Daily fresh fruits' },
    ]},
    { titre: 'Fruits frais pressés', note: '33 cl', plats: [
      { plat: 'Orange pressée', prix: '4,00 €' },
      { plat: 'Citron pressé', prix: '4,00 €' },
    ]},
    { titre: 'Cool drinks', plats: [
      { plat: 'Limonade Mascaret bio, 33 cl', prix: '4,00 €', detail: 'L’originale citronnée · Framboise hibiscus · Thé noir citron' },
      { plat: 'Coca-Cola, 25 cl', prix: '3,00 €' },
      { plat: 'Jus de fruits bio, 25 cl', prix: '4,00 €', detail: 'Abricot · Cocktail de fruits · Pomme' },
      { plat: 'Sirop à l’eau bio, 33 cl', prix: '2,00 €', detail: 'Grenadine · Citron · Menthe · Pêche' },
      { plat: 'Ice Tea maison, 33 cl', prix: '3,00 €' },
      { plat: 'Eau Abatilles plate ou gazeuse, 0,5 L', prix: '3,00 €' },
      { plat: 'Eau Abatilles plate ou gazeuse, 1 L', prix: '4,00 €' },
    ]},
    { titre: 'Beers', note: '33 cl', plats: [
      { plat: 'Mascaret bio', prix: '5,00 €', detail: 'Brassée à Bordeaux ! Blonde « The Gallery » · Blanche' },
      { plat: 'Nauera Local', prix: '5,00 €', detail: 'Brassée en Médoc ! Larmes des Dunes : blanche · Pale Angel : blonde · Moussting et Butterfly : blonde américaine (Pale Ale) · Wolissa : Indian Pale Ale · Redberry : ambrée, rousse · Totem : brune, avoine, orge, houblons' },
      { plat: 'Corona', prix: '5,00 €', detail: 'La Mexicaine…' },
      { plat: 'Hinano', prix: '6,00 €', detail: 'La Tahitienne…' },
      { plat: 'Bière du moment', prix: '6,00 €' },
      { plat: 'Ginger Ale', prix: '6,00 €' },
      { plat: 'La Plagiste by The Gallery, 50 cl', prix: '8,00 €', detail: 'Brassée à Montalivet !' },
      { plat: 'MontCalifornia, Local Beer, 50 cl', prix: '8,00 €' },
    ]},
    { titre: 'Hot drinks', plats: [
      { plat: 'Espresso bio', prix: '1,50 €' },
      { plat: 'Latte bio', prix: '4,00 €', detail: 'The Real One' },
      { plat: 'Cappuccino bio', prix: '4,00 €' },
      { plat: 'Chocolat chaud bio', prix: '4,00 €' },
      { plat: 'Viennois bio', prix: '4,00 €' },
      { plat: 'Thé vert ou noir bio', prix: '3,00 €' },
      { plat: 'Yogi Tea bio', prix: '3,00 €', detail: 'Au choix au comptoir' },
    ]},
    { titre: 'Vins rouges', note: 'Verre 12 cl / Bouteille 75 cl', plats: [
      { plat: 'Château Tour Haut-Caussan', prix: '5,00 € / 25,00 €', detail: 'Médoc' },
      { plat: 'Château Cascadais bio', prix: '4,00 € / 20,00 €', detail: 'Corbières' },
      { plat: 'Eva du Château Le Pey', prix: '4,00 € / 20,00 €', detail: 'Médoc' },
      { plat: 'Le Puits de la Cassagne', prix: '4,00 € / 20,00 €', detail: 'Côtes de Blaye' },
      { plat: 'Bordeaux by La Rose Mayat', prix: '4,00 € / 20,00 €', detail: 'Bordeaux' },
    ]},
    { titre: 'Vins blancs', note: 'Verre 12 cl / Bouteille 75 cl', plats: [
      { plat: 'Élise du Château Le Pey, sec', prix: '5,00 € / 25,00 €', detail: 'Médoc' },
      { plat: 'Bal des Papillons, doux', prix: '4,00 € / 20,00 €', detail: 'Côtes de Gascogne' },
    ]},
    { titre: 'Vins rosés', note: 'Verre 12 cl / Bouteille 75 cl', plats: [
      { plat: 'Sainte Marguerite bio', prix: '5,00 € / 25,00 €', detail: 'Côtes de Provence' },
      { plat: 'Le Puits de la Cassagne', prix: '4,00 € / 20,00 €', detail: 'Côtes de Blaye' },
    ]},
    { titre: 'Champagne', note: 'Bouteille 75 cl', plats: [
      { plat: 'Champagne B. Martin', prix: '45,00 €' },
    ]},
    { titre: 'Formule', plats: [
      { plat: 'Café + croissant', prix: '3,00 €' },
      { plat: 'Avec jus d’orange', prix: '5,00 €' },
      { plat: 'Supplément Latte, Cappuccino ou Thé', prix: '1,00 €' },
      { plat: 'Supplément Chocolat chaud ou Viennois', prix: '2,00 €' },
    ]},
    { titre: 'Breakfast', plats: [
      { plat: 'Pancakes', prix: '6,00 €', detail: 'Beurre, sirop d’érable. Recette maison !' },
      { plat: 'Salade de fruits frais', prix: '6,00 €' },
      { plat: 'Muesli', prix: '6,00 €', detail: 'Fromage blanc + fruits frais + muesli + miel' },
      { plat: 'Tartines', prix: '5,00 €', detail: 'Pain + beurre + confiture ou miel' },
      { plat: 'Œufs brouillés', prix: '8,00 €', detail: 'Pain frais + petit panaché de salades' },
    ]},
    { titre: 'Salades', note: 'Servies avec frites', plats: [
      { plat: 'King Salade', prix: '10,00 €', detail: 'Tarte maison + panaché de salades + tomates + avocat + graines' },
      { plat: 'Mermaid (vegan)', prix: '10,00 €', detail: 'Crumble de soja bio + panaché de salades + tomates + avocat + graines' },
      { plat: 'Vegan Fever (vegan)', prix: '10,00 €', detail: 'Houmous maison + avocats + panaché de salades + tomates + graines' },
      { plat: 'Salade Crudités', prix: '8,00 €', detail: 'Selon saison…' },
      { plat: 'Pâte à tartiner', prix: '8,00 €', detail: 'Houmous maison + betterave + guacamole + tapenade + olive + figue' },
    ]},
    { titre: 'Plats', plats: [
      { plat: 'Surf Burger', prix: '10,00 €', detail: 'Pain boulanger bio + steak vegan maison + sauce blanche maison + confiture d’oignons + aubergine + panaché de salades + frites' },
      { plat: 'Egg Burger', prix: '10,00 €', detail: 'Pain boulanger bio + steak vegan maison + œuf bio + sauce blanche maison + confiture d’oignons + aubergine + panaché de salades + frites' },
      { plat: 'Cheese Burger', prix: '11,00 €', detail: 'Pain boulanger bio + steak vegan maison + fromage + sauce blanche maison + confiture d’oignons + aubergine + panaché de salades + frites' },
      { plat: 'Club Sandwich', prix: '10,00 €', detail: 'Pain toasté + œufs bio + avocat + carottes + panaché de salades + frites' },
      { plat: 'Tortilla Burrito', prix: '10,00 €', detail: 'Tortilla + crumble de soja bio + haricots rouges + avocat + panaché de salades + frites + fromage' },
      { plat: 'Buddha Bowl', prix: '10,00 €', detail: 'Same Same But Different ! Riz + lentilles + avocat + ananas + panaché de salades + sauce spéciale maison' },
      { plat: 'Nasi Goreng', prix: '10,00 €', detail: 'Riz frit balinais aux légumes de saison + avocat + ananas + œuf bio + panaché de salades + sauce soja' },
      { plat: 'Mood of The Gallery', prix: '12,00 €' },
    ]},
    { titre: 'Kids portions', plats: [
      { plat: 'Œufs brouillés', prix: '8,00 €', detail: 'Avec frites, riz ou salade (jusqu’à 12h00)' },
      { plat: 'Portion de frites', prix: '5,00 €' },
      { plat: 'Mini Nasi Goreng', prix: '8,00 €', detail: 'Le même en plus petit !' },
    ]},
    { titre: 'Dinner', note: 'Service du soir uniquement', plats: [
      { plat: 'Salade de chèvres chauds', prix: '12,00 €', detail: 'Chèvres chauds sur toasts + panaché de salades + frites' },
      { plat: 'Camembert rôti au four', prix: '12,00 €', detail: 'Camembert rôti à l’ail & herbes de Provence + panaché de salades + frites' },
    ]},
    { titre: 'Desserts', plats: [
      { plat: 'Part de cake maison', prix: '4,00 €', detail: 'Parfums du jour au choix au comptoir' },
      { plat: 'Glaces Ben & Jerry’s', prix: '4,00 €', detail: 'Chunky Monkey (vegan) · Chocolate Fudge Brownie · Caramel Chew Chew · Topped Love Is… · Vanilla Pecan Brittle · Cookie Dough' },
    ]},
  ],

  reserver: { texte: 'Réserver', tel: '05 00 00 00 00' },
  pied: 'Come as you are · West coast, ocean side',
};
