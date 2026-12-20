const messages = {
    en: {
        choose: "Choose how to play",
        multiplayer: "Multiplayer",
        computerDescription: "Play against a simple built-in computer opponent. No name or login required.",
        multiplayerDescription: "Join a game with another player. A player name is required.",
        computerEngine: "Simple computer opponent (two-ply search). Pawns automatically promote to queens.",
        draw: "Draw. The game is over.",
    },
    de: {
        choose: "Wähle, wie du spielen möchtest",
        multiplayer: "Mehrspieler",
        computerDescription: "Spiele gegen einen einfachen eingebauten Computer-Gegner. Kein Name und keine Anmeldung erforderlich.",
        multiplayerDescription: "Spiele mit einem anderen Spieler. Ein Spielername ist erforderlich.",
        computerEngine: "Einfacher Computer-Gegner (Suche über zwei Halbzüge). Bauern werden automatisch in Damen umgewandelt.",
        draw: "Remis. Das Spiel ist beendet.",
    },
};

export function gameModeMessage(key: keyof typeof messages.en, locale: string): string {
    return messages[locale.toLowerCase().startsWith("de") ? "de" : "en"][key];
}
