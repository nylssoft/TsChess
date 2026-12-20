export const controls = {
    create<K extends keyof HTMLElementTagNameMap>(parent: HTMLElement, tag: K, className?: string, text?: string): HTMLElementTagNameMap[K] {
        const element = document.createElement(tag);
        if (className) element.className = className;
        if (text) element.textContent = text;
        parent.appendChild(element);
        return element;
    },
    createDiv(parent: HTMLElement, className?: string): HTMLDivElement {
        return this.create(parent, "div", className);
    },
    createSpan(parent: HTMLElement): HTMLSpanElement {
        return this.create(parent, "span");
    },
    createLabel(parent: HTMLElement, className?: string, text?: string): HTMLLabelElement {
        return this.create(parent, "label", className, text);
    },
    createButton(parent: HTMLElement, text: string, action: (button: HTMLButtonElement) => void, value?: string, className = "btn btn-primary my-1 me-2"): HTMLButtonElement {
        const button = this.create(parent, "button", className, text);
        button.type = "button";
        button.title = text;
        if (value) button.value = value;
        button.addEventListener("click", () => action(button));
        return button;
    },
    createImg(parent: HTMLElement, className: string | undefined, width: number, height: number, src: string | undefined, title: string): HTMLImageElement {
        const image = this.create(parent, "img", className);
        image.width = width;
        image.height = height;
        if (src) image.src = src;
        image.title = title;
        image.alt = title;
        image.draggable = false;
        return image;
    },
    createImageButton(parent: HTMLElement, title: string, action: () => void, image: string, size: number): HTMLButtonElement {
        const button = this.createButton(parent, "", action, undefined, "btn btn-outline-secondary");
        button.title = title;
        button.setAttribute("aria-label", title);
        this.createImg(button, undefined, size, size, image, title);
        return button;
    },
    createInputField(parent: HTMLElement, title: string, action: () => void, className: string, size: number, maxLength: number): HTMLInputElement {
        const input = this.create(parent, "input", className);
        input.title = title;
        input.setAttribute("aria-label", title);
        input.size = size;
        input.maxLength = maxLength;
        input.addEventListener("keyup", event => {
            if (event.key === "Enter") action();
        });
        return input;
    },
    createSelect(parent: HTMLElement, id: string, className: string, options: { name: string; value: string }[]): HTMLSelectElement {
        const select = this.create(parent, "select", className);
        select.id = id;
        select.name = id;
        for (const option of options) {
            const element = this.create(select, "option", undefined, option.name);
            element.value = option.value;
        }
        return select;
    },
    removeAllChildren(parent: HTMLElement): void {
        parent.replaceChildren();
    },
};
