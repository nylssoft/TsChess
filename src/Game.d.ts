export const chess: {
    loadFigureImages(): Promise<void>;
    renderInit(): void;
    pollState(): Promise<void>;
    onTimer(): void;
    onResize(): void;
};
