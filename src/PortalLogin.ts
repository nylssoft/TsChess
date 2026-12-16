const messages = {
    en: {
        missingSession: "Portal sign-in was not completed. Please try again.",
        wrongAccount: "You signed in with a different account. Sign out in the portal and sign in with the requested game name.",
        noTicket: "Could not join the game after signing in. Please try again.",
    },
    de: {
        missingSession: "Die Anmeldung im Portal wurde nicht abgeschlossen. Bitte versuche es erneut.",
        wrongAccount: "Du hast dich mit einem anderen Konto angemeldet. Melde dich im Portal ab und mit dem gewünschten Spielnamen an.",
        noTicket: "Das Spiel konnte nach der Anmeldung nicht betreten werden. Bitte versuche es erneut.",
    },
};

export function portalLoginMessage(key: keyof typeof messages.en, locale: string): string {
    return messages[locale.toLowerCase().startsWith("de") ? "de" : "en"][key];
}
