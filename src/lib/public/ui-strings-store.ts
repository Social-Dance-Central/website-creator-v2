/**
 * @file ui-strings-store.ts
 * @description Built-in translations for the Store section (Store plugin): filter
 * chips, product cards, the options popup, the basket and checkout. Kept OUT of the
 * shared table behind ./ui-strings.ts on purpose: that table ships in every site's
 * startup bundle, while these strings load only with the Store section's own chunk.
 * Read them through `st()` / `stf()` below.
 *
 * Covers en, es, ca, fr, de, it, pt, nl like ./ui-strings-app.ts; every other
 * language falls back to English. `{name}`-style placeholders are filled by `stf()`.
 */
import { fillPlaceholders, pickLocalized } from "@shared/localized";

export const STORE_UI_STRINGS = {
  storeAll: {
    en: "All", es: "Todo", ca: "Tot", fr: "Tout", de: "Alle", it: "Tutti", pt: "Tudo", nl: "Alles",
  },
  storeFilterLabel: {
    en: "Filter products", es: "Filtrar productos", ca: "Filtra els productes", fr: "Filtrer les produits",
    de: "Produkte filtern", it: "Filtra i prodotti", pt: "Filtrar produtos", nl: "Producten filteren",
  },
  storeProductCount: {
    en: "{count} products", es: "{count} productos", ca: "{count} productes", fr: "{count} produits",
    de: "{count} Produkte", it: "{count} prodotti", pt: "{count} produtos", nl: "{count} producten",
  },
  storeFrom: {
    en: "From {price}", es: "Desde {price}", ca: "Des de {price}", fr: "À partir de {price}",
    de: "Ab {price}", it: "Da {price}", pt: "Desde {price}", nl: "Vanaf {price}",
  },
  storeChooseOptions: {
    en: "Choose options", es: "Elegir opciones", ca: "Tria les opcions", fr: "Choisir les options",
    de: "Optionen wählen", it: "Scegli le opzioni", pt: "Escolher opções", nl: "Opties kiezen",
  },
  storeChooseOptionsFor: {
    en: "Choose options for {product}", es: "Elegir opciones de {product}", ca: "Tria les opcions de {product}",
    fr: "Choisir les options de {product}", de: "Optionen für {product} wählen", it: "Scegli le opzioni di {product}",
    pt: "Escolher opções de {product}", nl: "Opties kiezen voor {product}",
  },
  storeSoldOut: {
    en: "Sold out", es: "Agotado", ca: "Esgotat", fr: "Épuisé", de: "Ausverkauft", it: "Esaurito", pt: "Esgotado", nl: "Uitverkocht",
  },
  storeColour: {
    en: "Colour", es: "Color", ca: "Color", fr: "Couleur", de: "Farbe", it: "Colore", pt: "Cor", nl: "Kleur",
  },
  storeSize: {
    en: "Size", es: "Talla", ca: "Talla", fr: "Taille", de: "Größe", it: "Taglia", pt: "Tamanho", nl: "Maat",
  },
  storeSelect: {
    en: "Select", es: "Seleccionar", ca: "Selecciona", fr: "Sélectionner", de: "Auswählen", it: "Seleziona", pt: "Selecionar", nl: "Kiezen",
  },
  storeQuantity: {
    en: "Quantity", es: "Cantidad", ca: "Quantitat", fr: "Quantité", de: "Menge", it: "Quantità", pt: "Quantidade", nl: "Aantal",
  },
  storeQuantityFor: {
    en: "Quantity for {item}", es: "Cantidad de {item}", ca: "Quantitat de {item}", fr: "Quantité pour {item}",
    de: "Menge für {item}", it: "Quantità per {item}", pt: "Quantidade de {item}", nl: "Aantal voor {item}",
  },
  storeChooseToContinue: {
    en: "Choose your options to continue.", es: "Elige tus opciones para continuar.", ca: "Tria les opcions per continuar.",
    fr: "Choisissez vos options pour continuer.", de: "Wähle deine Optionen, um fortzufahren.", it: "Scegli le opzioni per continuare.",
    pt: "Escolha as opções para continuar.", nl: "Kies je opties om verder te gaan.",
  },
  storeAddToBasket: {
    en: "Add to basket", es: "Añadir a la cesta", ca: "Afegeix a la cistella", fr: "Ajouter au panier",
    de: "In den Warenkorb", it: "Aggiungi al carrello", pt: "Adicionar ao cesto", nl: "In winkelmand",
  },
  storeAddCount: {
    en: "Add {count} to basket", es: "Añadir {count} a la cesta", ca: "Afegeix {count} a la cistella", fr: "Ajouter {count} au panier",
    de: "{count} in den Warenkorb", it: "Aggiungi {count} al carrello", pt: "Adicionar {count} ao cesto", nl: "{count} in winkelmand",
  },
  storeAdded: {
    en: "Added to your basket: {item}", es: "Añadido a tu cesta: {item}", ca: "Afegit a la cistella: {item}",
    fr: "Ajouté à votre panier : {item}", de: "Zum Warenkorb hinzugefügt: {item}", it: "Aggiunto al carrello: {item}",
    pt: "Adicionado ao cesto: {item}", nl: "Toegevoegd aan je winkelmand: {item}",
  },
  storeContinue: {
    en: "Continue shopping", es: "Seguir comprando", ca: "Continua comprant", fr: "Continuer mes achats",
    de: "Weiter einkaufen", it: "Continua lo shopping", pt: "Continuar a comprar", nl: "Verder winkelen",
  },
  storeViewBasket: {
    en: "View basket", es: "Ver cesta", ca: "Mostra la cistella", fr: "Voir le panier",
    de: "Warenkorb ansehen", it: "Vedi carrello", pt: "Ver cesto", nl: "Winkelmand bekijken",
  },
  storeBasketButton: {
    en: "Basket · {count}", es: "Cesta · {count}", ca: "Cistella · {count}", fr: "Panier · {count}",
    de: "Warenkorb · {count}", it: "Carrello · {count}", pt: "Cesto · {count}", nl: "Winkelmand · {count}",
  },
  storeYourBasket: {
    en: "Your basket", es: "Tu cesta", ca: "La teva cistella", fr: "Votre panier",
    de: "Dein Warenkorb", it: "Il tuo carrello", pt: "O seu cesto", nl: "Je winkelmand",
  },
  storeItemCount: {
    en: "{count} items", es: "{count} artículos", ca: "{count} articles", fr: "{count} articles",
    de: "{count} Artikel", it: "{count} articoli", pt: "{count} artigos", nl: "{count} artikelen",
  },
  storeItemCountOne: {
    en: "1 item", es: "1 artículo", ca: "1 article", fr: "1 article", de: "1 Artikel", it: "1 articolo", pt: "1 artigo", nl: "1 artikel",
  },
  storeEmptyBasket: {
    en: "Your basket is empty. Choose a product above to get started.", es: "Tu cesta está vacía. Elige un producto para empezar.",
    ca: "La cistella és buida. Tria un producte per començar.", fr: "Votre panier est vide. Choisissez un produit pour commencer.",
    de: "Dein Warenkorb ist leer. Wähle oben ein Produkt aus.", it: "Il carrello è vuoto. Scegli un prodotto per iniziare.",
    pt: "O seu cesto está vazio. Escolha um produto para começar.", nl: "Je winkelmand is leeg. Kies hierboven een product.",
  },
  storeEach: {
    en: "{price} each", es: "{price} cada uno", ca: "{price} cadascun", fr: "{price} l'unité",
    de: "je {price}", it: "{price} cad.", pt: "{price} cada", nl: "{price} per stuk",
  },
  storeRemove: {
    en: "Remove", es: "Quitar", ca: "Treu", fr: "Retirer", de: "Entfernen", it: "Rimuovi", pt: "Remover", nl: "Verwijderen",
  },
  storeRemoveItem: {
    en: "Remove {item}", es: "Quitar {item}", ca: "Treu {item}", fr: "Retirer {item}",
    de: "{item} entfernen", it: "Rimuovi {item}", pt: "Remover {item}", nl: "{item} verwijderen",
  },
  storeSubtotal: {
    en: "Item subtotal", es: "Subtotal", ca: "Subtotal", fr: "Sous-total", de: "Zwischensumme", it: "Subtotale", pt: "Subtotal", nl: "Subtotaal",
  },
  storeCheckout: {
    en: "Checkout", es: "Pagar", ca: "Paga", fr: "Commander", de: "Zur Kasse", it: "Vai alla cassa", pt: "Finalizar compra", nl: "Afrekenen",
  },
  storeCheckoutNote: {
    en: "Checkout opens The Role Rotation Store in a new tab with exactly these items. Shipping and the final total are calculated there.",
    es: "El pago abre The Role Rotation Store en una pestaña nueva con estos artículos. El envío y el total final se calculan allí.",
    ca: "El pagament obre The Role Rotation Store en una pestanya nova amb aquests articles. L'enviament i el total final s'hi calculen.",
    fr: "Le paiement ouvre The Role Rotation Store dans un nouvel onglet avec ces articles. La livraison et le total y sont calculés.",
    de: "Die Kasse öffnet The Role Rotation Store in einem neuen Tab mit genau diesen Artikeln. Versand und Endsumme werden dort berechnet.",
    it: "Il pagamento apre The Role Rotation Store in una nuova scheda con questi articoli. Spedizione e totale vengono calcolati lì.",
    pt: "O pagamento abre The Role Rotation Store num novo separador com estes artigos. O envio e o total final são calculados lá.",
    nl: "Afrekenen opent The Role Rotation Store in een nieuw tabblad met precies deze artikelen. Verzending en totaal worden daar berekend.",
  },
  storeProductDetails: {
    en: "Full product details", es: "Detalles del producto", ca: "Detalls del producte", fr: "Détails du produit",
    de: "Alle Produktdetails", it: "Dettagli del prodotto", pt: "Detalhes do produto", nl: "Alle productdetails",
  },
  storeClose: {
    en: "Close", es: "Cerrar", ca: "Tanca", fr: "Fermer", de: "Schließen", it: "Chiudi", pt: "Fechar", nl: "Sluiten",
  },
  storePhoto: {
    en: "Photo {n}", es: "Foto {n}", ca: "Foto {n}", fr: "Photo {n}", de: "Foto {n}", it: "Foto {n}", pt: "Foto {n}", nl: "Foto {n}",
  },
  storeNoProducts: {
    en: "No products added yet", es: "Aún no hay productos", ca: "Encara no hi ha productes", fr: "Aucun produit pour l'instant",
    de: "Noch keine Produkte", it: "Ancora nessun prodotto", pt: "Ainda não há produtos", nl: "Nog geen producten",
  },
} as const;

export type StoreUiStringKey = keyof typeof STORE_UI_STRINGS;

/** A Store string in the page language (English fallback). */
export function st(key: StoreUiStringKey, lang: string | undefined): string {
  return pickLocalized(STORE_UI_STRINGS[key], lang);
}

/** {@link st} with `{name}` placeholders filled. */
export function stf(key: StoreUiStringKey, lang: string | undefined, vars: Record<string, string | number>): string {
  return fillPlaceholders(st(key, lang), vars);
}
