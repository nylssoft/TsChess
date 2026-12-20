const help = {
    de: `<h2>Hilfe für Schach</h2>
<h3>Spiel und Regeln</h3>
<p>Informationen zu den Schachregeln und zur Geschichte des Spiels findest du auf <a href="https://de.wikipedia.org/wiki/Schach" class="external" target="_blank" rel="noopener noreferrer">Wikipedia</a>.</p>
<p>Wähle ein Computerspiel oder ein Mehrspielerspiel und anschließend deine Farbe und die Bedenkzeit. Im Computerspiel gelten die üblichen Schachregeln; eigene Bauern werden beim Erreichen der letzten Reihe automatisch in Damen umgewandelt.</p>
<p>Im Mehrspielermodus gibt es zusätzlich die Spielvariante „Blitzschach“: Hier wird Schach nicht angezeigt, der König darf ins Schach ziehen und kann geschlagen werden. Diese Variante steht im Computerspiel nicht zur Verfügung.</p>
<h3>Figuren ziehen</h3>
<p>Wähle eine eigene Figur aus, für die ein Zug möglich ist. Die Figur wird markiert. Wähle anschließend das Zielfeld oder ziehe die Figur mit gedrückter Maustaste beziehungsweise per Berührung dorthin.</p>
<p>Du kannst den letzten Zug anzeigen, aufgeben oder nach dem Spiel eine neue Partie starten.</p>`,
    en: `<h2>Chess help</h2>
<h3>Games and rules</h3>
<p>For chess rules and the history of the game, see <a href="https://en.wikipedia.org/wiki/Chess" class="external" target="_blank" rel="noopener noreferrer">Wikipedia</a>.</p>
<p>Choose a computer game or multiplayer, then choose your color and time limit. Computer games use standard chess rules; your pawns automatically promote to queens on reaching the last rank.</p>
<p>Multiplayer also offers a “fast chess” variant: check is not displayed, the king may move into check, and it can be captured. This variant is not available in computer games.</p>
<h3>Moving pieces</h3>
<p>Select one of your pieces that has a legal move. The piece is highlighted. Then select its destination, or drag it there with a mouse or touch.</p>
<p>You can view the last move, resign, or start a new game after the game ends.</p>`,
};

export const getHelpText = (locale) => locale.toLowerCase().startsWith("de") ? help.de : help.en;
