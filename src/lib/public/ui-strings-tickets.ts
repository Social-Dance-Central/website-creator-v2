/**
 * @file ui-strings-tickets.ts
 * @description Built-in translations for the Ticket store section (Ticket store plugin): pass
 * cards, the holder form, payment and confirmation. Kept OUT of the shared table behind
 * ./ui-strings.ts on purpose: that table ships in every site's startup bundle, while these
 * strings load only with the Ticket store section's own chunk. Read them through `tt()` /
 * `ttf()` below.
 *
 * Covers en, es, ca, fr, de, it, pt, nl like ./ui-strings-store.ts; every other language
 * falls back to English. `{name}`-style placeholders are filled by `ttf()`.
 */
import { fillPlaceholders, pickLocalized } from "@shared/localized";

export const TICKET_UI_STRINGS = {
  ticketsNoPasses: {
    en: "No tickets on sale yet", es: "Aún no hay entradas a la venta", ca: "Encara no hi ha entrades a la venda", fr: "Pas encore de billets en vente",
    de: "Noch keine Tickets im Verkauf", it: "Nessun biglietto ancora in vendita", pt: "Ainda não há bilhetes à venda", nl: "Nog geen tickets te koop",
  },
  ticketsSoldOut: {
    en: "Sold out", es: "Agotado", ca: "Esgotat", fr: "Épuisé", de: "Ausverkauft", it: "Esaurito", pt: "Esgotado", nl: "Uitverkocht",
  },
  ticketsLeft: {
    en: "{count} left", es: "Quedan {count}", ca: "En queden {count}", fr: "Plus que {count}", de: "Noch {count}", it: "Ne restano {count}", pt: "Restam {count}", nl: "Nog {count}",
  },
  ticketsAddOne: {
    en: "Add one {pass}", es: "Añadir una {pass}", ca: "Afegeix una {pass}", fr: "Ajouter un {pass}", de: "Ein {pass} hinzufügen", it: "Aggiungi un {pass}", pt: "Adicionar um {pass}", nl: "Eén {pass} toevoegen",
  },
  ticketsRemoveOne: {
    en: "Remove one {pass}", es: "Quitar una {pass}", ca: "Treu una {pass}", fr: "Retirer un {pass}", de: "Ein {pass} entfernen", it: "Togli un {pass}", pt: "Remover um {pass}", nl: "Eén {pass} verwijderen",
  },
  ticketsQuantity: {
    en: "Number of {pass}", es: "Cantidad de {pass}", ca: "Quantitat de {pass}", fr: "Nombre de {pass}", de: "Anzahl {pass}", it: "Numero di {pass}", pt: "Quantidade de {pass}", nl: "Aantal {pass}",
  },
  ticketsMax: {
    en: "Up to {max} tickets per order", es: "Hasta {max} entradas por pedido", ca: "Fins a {max} entrades per comanda", fr: "Jusqu'à {max} billets par commande",
    de: "Bis zu {max} Tickets pro Bestellung", it: "Fino a {max} biglietti per ordine", pt: "Até {max} bilhetes por encomenda", nl: "Tot {max} tickets per bestelling",
  },
  ticketsWho: {
    en: "Who's coming?", es: "¿Quién viene?", ca: "Qui ve?", fr: "Qui vient ?", de: "Wer kommt?", it: "Chi viene?", pt: "Quem vem?", nl: "Wie komt er?",
  },
  ticketsTicketN: {
    en: "Ticket {n} · {pass}", es: "Entrada {n} · {pass}", ca: "Entrada {n} · {pass}", fr: "Billet {n} · {pass}", de: "Ticket {n} · {pass}", it: "Biglietto {n} · {pass}", pt: "Bilhete {n} · {pass}", nl: "Ticket {n} · {pass}",
  },
  ticketsName: {
    en: "Full name", es: "Nombre y apellidos", ca: "Nom i cognoms", fr: "Nom complet", de: "Vollständiger Name", it: "Nome e cognome", pt: "Nome completo", nl: "Volledige naam",
  },
  ticketsRole: {
    en: "Dance role", es: "Rol de baile", ca: "Rol de ball", fr: "Rôle de danse", de: "Tanzrolle", it: "Ruolo di ballo", pt: "Papel na dança", nl: "Dansrol",
  },
  ticketsRoleLeader: {
    en: "Leader", es: "Leader", ca: "Leader", fr: "Leader", de: "Leader", it: "Leader", pt: "Leader", nl: "Leader",
  },
  ticketsRoleFollower: {
    en: "Follower", es: "Follower", ca: "Follower", fr: "Follower", de: "Follower", it: "Follower", pt: "Follower", nl: "Follower",
  },
  ticketsRoleRotation: {
    // A name, not translated (owner 2026-12-02).
    en: "RoleRotation", es: "RoleRotation", ca: "RoleRotation", fr: "RoleRotation", de: "RoleRotation", it: "RoleRotation", pt: "RoleRotation", nl: "RoleRotation",
  },
  ticketsChooseRole: {
    en: "Choose…", es: "Elige…", ca: "Tria…", fr: "Choisir…", de: "Wählen…", it: "Scegli…", pt: "Escolher…", nl: "Kies…",
  },
  ticketsHolderEmail: {
    en: "Their email (optional, they get this ticket too)", es: "Su email (opcional, también recibe esta entrada)", ca: "El seu correu (opcional, també rep aquesta entrada)",
    fr: "Son e-mail (facultatif, il reçoit aussi ce billet)", de: "E-Mail (optional, erhält dieses Ticket auch)", it: "La sua email (facoltativa, riceve anche questo biglietto)",
    pt: "O email dele (opcional, também recebe este bilhete)", nl: "Hun e-mail (optioneel, krijgt dit ticket ook)",
  },
  ticketsBuyer: {
    en: "Your details", es: "Tus datos", ca: "Les teves dades", fr: "Vos coordonnées", de: "Deine Angaben", it: "I tuoi dati", pt: "Os teus dados", nl: "Jouw gegevens",
  },
  ticketsBuyerName: {
    en: "Your name", es: "Tu nombre", ca: "El teu nom", fr: "Votre nom", de: "Dein Name", it: "Il tuo nome", pt: "O teu nome", nl: "Jouw naam",
  },
  ticketsBuyerEmail: {
    en: "Email for your tickets", es: "Email para tus entradas", ca: "Correu per a les entrades", fr: "E-mail pour vos billets",
    de: "E-Mail für deine Tickets", it: "Email per i tuoi biglietti", pt: "Email para os teus bilhetes", nl: "E-mail voor je tickets",
  },
  ticketsBookingFee: {
    en: "Booking fee", es: "Gastos de gestión", ca: "Despeses de gestió", fr: "Frais de réservation", de: "Buchungsgebühr", it: "Commissione di prenotazione", pt: "Taxa de reserva", nl: "Boekingskosten",
  },
  ticketsPlusFee: {
    en: "+ {fee} booking fee", es: "+ {fee} de gastos de gestión", ca: "+ {fee} de despeses de gestió", fr: "+ {fee} de frais de réservation",
    de: "+ {fee} Buchungsgebühr", it: "+ {fee} di commissione", pt: "+ {fee} de taxa de reserva", nl: "+ {fee} boekingskosten",
  },
  ticketsPromoCode: {
    en: "Promo code", es: "Código promocional", ca: "Codi promocional", fr: "Code promo", de: "Gutscheincode", it: "Codice promozionale", pt: "Código promocional", nl: "Kortingscode",
  },
  ticketsPromoApply: {
    en: "Apply", es: "Aplicar", ca: "Aplica", fr: "Appliquer", de: "Einlösen", it: "Applica", pt: "Aplicar", nl: "Toepassen",
  },
  ticketsPromoRemove: {
    en: "Remove", es: "Quitar", ca: "Treu", fr: "Retirer", de: "Entfernen", it: "Rimuovi", pt: "Remover", nl: "Verwijderen",
  },
  ticketsPromoUnknown: {
    en: "This code doesn't work: it may be mistyped, ended or used up.", es: "Este código no funciona: puede que esté mal escrito, caducado o agotado.", ca: "Aquest codi no funciona: potser està mal escrit, caducat o esgotat.", fr: "Ce code ne fonctionne pas : il est peut-être mal saisi, expiré ou épuisé.", de: "Dieser Code funktioniert nicht: Er ist vielleicht falsch geschrieben, abgelaufen oder aufgebraucht.", it: "Questo codice non funziona: potrebbe essere scritto male, scaduto o esaurito.", pt: "Este código não funciona: pode estar mal escrito, expirado ou esgotado.", nl: "Deze code werkt niet: misschien verkeerd getypt, verlopen of opgebruikt.",
  },
  ticketsPromoOtherPasses: {
    en: "This code is for other passes.", es: "Este código es para otros pases.", ca: "Aquest codi és per a altres passis.", fr: "Ce code est valable pour d'autres pass.", de: "Dieser Code gilt für andere Pässe.", it: "Questo codice vale per altri pass.", pt: "Este código é para outros passes.", nl: "Deze code geldt voor andere passen.",
  },
  ticketsDiscount: {
    en: "Discount ({code})", es: "Descuento ({code})", ca: "Descompte ({code})", fr: "Réduction ({code})", de: "Rabatt ({code})", it: "Sconto ({code})", pt: "Desconto ({code})", nl: "Korting ({code})",
  },
  ticketsSubtotal: {
    en: "Tickets", es: "Entradas", ca: "Entrades", fr: "Billets", de: "Tickets", it: "Biglietti", pt: "Bilhetes", nl: "Tickets",
  },
  ticketsTotal: {
    en: "Total", es: "Total", ca: "Total", fr: "Total", de: "Gesamt", it: "Totale", pt: "Total", nl: "Totaal",
  },
  ticketsPay: {
    en: "Pay {total}", es: "Pagar {total}", ca: "Paga {total}", fr: "Payer {total}", de: "{total} bezahlen", it: "Paga {total}", pt: "Pagar {total}", nl: "{total} betalen",
  },
  ticketsSecure: {
    en: "Secure payment by Stripe. Your card details never reach this site.", es: "Pago seguro con Stripe. Los datos de tu tarjeta nunca llegan a esta web.",
    ca: "Pagament segur amb Stripe. Les dades de la targeta mai arriben a aquesta web.", fr: "Paiement sécurisé par Stripe. Vos données de carte n'arrivent jamais sur ce site.",
    de: "Sichere Zahlung mit Stripe. Deine Kartendaten erreichen diese Seite nie.", it: "Pagamento sicuro con Stripe. I dati della carta non arrivano mai a questo sito.",
    pt: "Pagamento seguro com Stripe. Os dados do cartão nunca chegam a este site.", nl: "Veilig betalen via Stripe. Je kaartgegevens komen nooit op deze site.",
  },
  ticketsBack: {
    en: "Change order", es: "Cambiar pedido", ca: "Canvia la comanda", fr: "Modifier la commande", de: "Bestellung ändern", it: "Modifica ordine", pt: "Alterar encomenda", nl: "Bestelling wijzigen",
  },
  ticketsLoadingPayment: {
    en: "Loading payment…", es: "Cargando el pago…", ca: "Carregant el pagament…", fr: "Chargement du paiement…", de: "Zahlung wird geladen…", it: "Caricamento del pagamento…", pt: "A carregar o pagamento…", nl: "Betaling laden…",
  },
  ticketsPreview: {
    en: "Payments open on the published site.", es: "Los pagos se abren en la web publicada.", ca: "Els pagaments s'obren a la web publicada.", fr: "Les paiements s'ouvrent sur le site publié.",
    de: "Zahlungen öffnen sich auf der veröffentlichten Seite.", it: "I pagamenti si aprono sul sito pubblicato.", pt: "Os pagamentos abrem no site publicado.", nl: "Betalingen openen op de gepubliceerde site.",
  },
  ticketsNotOpen: {
    en: "Ticket sales are not open yet.", es: "La venta de entradas aún no está abierta.", ca: "La venda d'entrades encara no és oberta.", fr: "La billetterie n'est pas encore ouverte.",
    de: "Der Ticketverkauf ist noch nicht geöffnet.", it: "La vendita dei biglietti non è ancora aperta.", pt: "A venda de bilhetes ainda não está aberta.", nl: "De ticketverkoop is nog niet open.",
  },
  ticketsError: {
    en: "Something went wrong. Please try again.", es: "Algo ha fallado. Inténtalo de nuevo.", ca: "Alguna cosa ha fallat. Torna-ho a provar.", fr: "Une erreur s'est produite. Veuillez réessayer.",
    de: "Etwas ist schiefgelaufen. Bitte versuche es erneut.", it: "Qualcosa è andato storto. Riprova.", pt: "Algo correu mal. Tenta de novo.", nl: "Er ging iets mis. Probeer het opnieuw.",
  },
  ticketsTooMany: {
    en: "Too many requests. Please wait a few minutes.", es: "Demasiados intentos. Espera unos minutos.", ca: "Massa intents. Espera uns minuts.", fr: "Trop de tentatives. Patientez quelques minutes.",
    de: "Zu viele Versuche. Bitte warte ein paar Minuten.", it: "Troppi tentativi. Attendi qualche minuto.", pt: "Demasiadas tentativas. Espera alguns minutos.", nl: "Te veel pogingen. Wacht een paar minuten.",
  },
  ticketsSoldOutNow: {
    en: "Not enough tickets left for this order. The numbers are updated.", es: "No quedan suficientes entradas para este pedido. Hemos actualizado las cantidades.",
    ca: "No queden prou entrades per a aquesta comanda. Hem actualitzat les quantitats.", fr: "Il ne reste pas assez de billets pour cette commande. Les quantités sont à jour.",
    de: "Für diese Bestellung sind nicht genug Tickets übrig. Die Zahlen sind aktualisiert.", it: "Non restano abbastanza biglietti per questo ordine. Le quantità sono aggiornate.",
    pt: "Não restam bilhetes suficientes para esta encomenda. As quantidades foram atualizadas.", nl: "Er zijn niet genoeg tickets over voor deze bestelling. De aantallen zijn bijgewerkt.",
  },
  ticketsThanks: {
    en: "Thank you! Your payment is confirmed.", es: "¡Gracias! Tu pago está confirmado.", ca: "Gràcies! El pagament està confirmat.", fr: "Merci ! Votre paiement est confirmé.",
    de: "Danke! Deine Zahlung ist bestätigt.", it: "Grazie! Il pagamento è confermato.", pt: "Obrigado! O pagamento está confirmado.", nl: "Bedankt! Je betaling is bevestigd.",
  },
  ticketsEmailSent: {
    en: "Your tickets are on their way to your email.", es: "Tus entradas van de camino a tu email.", ca: "Les entrades van de camí al teu correu.", fr: "Vos billets sont en route vers votre e-mail.",
    de: "Deine Tickets sind unterwegs in dein Postfach.", it: "I tuoi biglietti stanno arrivando alla tua email.", pt: "Os teus bilhetes estão a caminho do teu email.", nl: "Je tickets zijn onderweg naar je e-mail.",
  },
  ticketsEmailLater: {
    en: "Your tickets will reach your email in a few minutes.", es: "Tus entradas llegarán a tu email en unos minutos.", ca: "Les entrades arribaran al teu correu en uns minuts.",
    fr: "Vos billets arriveront par e-mail dans quelques minutes.", de: "Deine Tickets kommen in ein paar Minuten per E-Mail.", it: "I biglietti arriveranno via email tra qualche minuto.",
    pt: "Os bilhetes chegam ao teu email dentro de minutos.", nl: "Je tickets komen binnen enkele minuten per e-mail.",
  },
  ticketsProcessing: {
    en: "Your payment is being confirmed. Your tickets will come by email.", es: "Tu pago se está confirmando. Recibirás las entradas por email.",
    ca: "El pagament s'està confirmant. Rebràs les entrades per correu.", fr: "Votre paiement est en cours de confirmation. Vos billets arriveront par e-mail.",
    de: "Deine Zahlung wird bestätigt. Deine Tickets kommen per E-Mail.", it: "Il pagamento è in conferma. I biglietti arriveranno via email.",
    pt: "O pagamento está a ser confirmado. Os bilhetes chegam por email.", nl: "Je betaling wordt bevestigd. Je tickets komen per e-mail.",
  },
  ticketsExpired: {
    en: "This payment was not completed. You can order again.", es: "Este pago no se completó. Puedes volver a pedir.", ca: "Aquest pagament no es va completar. Pots tornar a demanar.",
    fr: "Ce paiement n'a pas abouti. Vous pouvez recommander.", de: "Diese Zahlung wurde nicht abgeschlossen. Du kannst neu bestellen.", it: "Questo pagamento non è stato completato. Puoi ordinare di nuovo.",
    pt: "Este pagamento não foi concluído. Podes encomendar de novo.", nl: "Deze betaling is niet voltooid. Je kunt opnieuw bestellen.",
  },
  ticketsBuyMore: {
    en: "Buy more tickets", es: "Comprar más entradas", ca: "Compra més entrades", fr: "Acheter d'autres billets", de: "Weitere Tickets kaufen", it: "Compra altri biglietti", pt: "Comprar mais bilhetes", nl: "Meer tickets kopen",
  },
  ticketsYourTickets: {
    en: "Your tickets", es: "Tus entradas", ca: "Les teves entrades", fr: "Vos billets", de: "Deine Tickets", it: "I tuoi biglietti", pt: "Os teus bilhetes", nl: "Je tickets",
  },
  ticketsProblemHolderName: {
    en: "Enter a name for every ticket.", es: "Escribe un nombre para cada entrada.", ca: "Escriu un nom per a cada entrada.", fr: "Indiquez un nom pour chaque billet.",
    de: "Gib für jedes Ticket einen Namen ein.", it: "Inserisci un nome per ogni biglietto.", pt: "Escreve um nome para cada bilhete.", nl: "Vul voor elk ticket een naam in.",
  },
  ticketsProblemRole: {
    en: "Choose a dance role for every ticket.", es: "Elige un rol de baile para cada entrada.", ca: "Tria un rol de ball per a cada entrada.", fr: "Choisissez un rôle pour chaque billet.",
    de: "Wähle für jedes Ticket eine Tanzrolle.", it: "Scegli un ruolo per ogni biglietto.", pt: "Escolhe um papel para cada bilhete.", nl: "Kies voor elk ticket een dansrol.",
  },
  ticketsProblemHolderEmail: {
    en: "Check the ticket emails.", es: "Revisa los emails de las entradas.", ca: "Revisa els correus de les entrades.", fr: "Vérifiez les e-mails des billets.",
    de: "Prüfe die E-Mails der Tickets.", it: "Controlla le email dei biglietti.", pt: "Verifica os emails dos bilhetes.", nl: "Controleer de e-mails van de tickets.",
  },
  ticketsProblemBuyerName: {
    en: "Enter your name.", es: "Escribe tu nombre.", ca: "Escriu el teu nom.", fr: "Indiquez votre nom.", de: "Gib deinen Namen ein.", it: "Inserisci il tuo nome.", pt: "Escreve o teu nome.", nl: "Vul je naam in.",
  },
  ticketsProblemBuyerEmail: {
    en: "Enter a valid email for your tickets.", es: "Escribe un email válido para tus entradas.", ca: "Escriu un correu vàlid per a les entrades.", fr: "Indiquez un e-mail valide pour vos billets.",
    de: "Gib eine gültige E-Mail für deine Tickets ein.", it: "Inserisci un'email valida per i biglietti.", pt: "Escreve um email válido para os bilhetes.", nl: "Vul een geldig e-mailadres in voor je tickets.",
  },
  // Consent boxes: "{link}" is where the linked words go (ticketsTermsLink / ticketsTransferableLink).
  ticketsAcceptTerms: {
    en: "I accept the {link}.", es: "Acepto los {link}.", ca: "Accepto els {link}.", fr: "J'accepte les {link}.",
    de: "Ich akzeptiere die {link}.", it: "Accetto i {link}.", pt: "Aceito os {link}.", nl: "Ik ga akkoord met de {link}.",
  },
  ticketsTermsLink: {
    en: "terms and conditions", es: "términos y condiciones", ca: "termes i condicions", fr: "conditions générales",
    de: "Allgemeinen Geschäftsbedingungen", it: "termini e condizioni", pt: "termos e condições", nl: "algemene voorwaarden",
  },
  ticketsNonRefundable: {
    en: "Tickets are non-refundable, only {link}.", es: "Las entradas no son reembolsables, solo {link}.", ca: "Les entrades no són reemborsables, només {link}.",
    fr: "Les billets ne sont pas remboursables, seulement {link}.", de: "Tickets sind nicht erstattbar, nur {link}.", it: "I biglietti non sono rimborsabili, solo {link}.",
    pt: "Os bilhetes não são reembolsáveis, apenas {link}.", nl: "Tickets worden niet terugbetaald, alleen {link}.",
  },
  ticketsTransferableLink: {
    en: "transferable", es: "transferibles", ca: "transferibles", fr: "transférables", de: "übertragbar", it: "trasferibili", pt: "transferíveis", nl: "overdraagbaar",
  },
  ticketsProblemTerms: {
    en: "Accept the terms and conditions to continue.", es: "Acepta los términos y condiciones para continuar.", ca: "Accepta els termes i condicions per continuar.",
    fr: "Acceptez les conditions générales pour continuer.", de: "Akzeptiere die Allgemeinen Geschäftsbedingungen, um fortzufahren.", it: "Accetta i termini e condizioni per continuare.",
    pt: "Aceita os termos e condições para continuar.", nl: "Ga akkoord met de algemene voorwaarden om verder te gaan.",
  },
  ticketsProblemNonRefundable: {
    en: "Confirm that tickets are non-refundable to continue.", es: "Confirma que las entradas no son reembolsables para continuar.", ca: "Confirma que les entrades no són reemborsables per continuar.",
    fr: "Confirmez que les billets ne sont pas remboursables pour continuer.", de: "Bestätige, dass Tickets nicht erstattbar sind, um fortzufahren.", it: "Conferma che i biglietti non sono rimborsabili per continuare.",
    pt: "Confirma que os bilhetes não são reembolsáveis para continuar.", nl: "Bevestig dat tickets niet worden terugbetaald om verder te gaan.",
  },
} as const;

export type TicketUiStringKey = keyof typeof TICKET_UI_STRINGS;

/** A Ticket store string in the page language (English fallback). */
export function tt(key: TicketUiStringKey, lang: string | undefined): string {
  return pickLocalized(TICKET_UI_STRINGS[key], lang);
}

/** {@link tt} with `{name}` placeholders filled. */
export function ttf(key: TicketUiStringKey, lang: string | undefined, vars: Record<string, string | number>): string {
  return fillPlaceholders(tt(key, lang), vars);
}
