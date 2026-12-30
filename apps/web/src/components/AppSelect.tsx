import { useEffect, useId, useRef, useState } from "react";

export type SelectOption = { value: string; label: string };

type Props = {
    value: string;
    options: SelectOption[];
    onChange: (value: string) => void;
    ariaLabel: string;
    disabled?: boolean;
};

export default function AppSelect({ value, options, onChange, ariaLabel, disabled = false }: Props) {
    const [open, setOpen] = useState(false);
    const [active, setActive] = useState(Math.max(0, options.findIndex((option) => option.value === value)));
    const root = useRef<HTMLDivElement>(null);
    const listId = useId();
    const selected = options.find((option) => option.value === value);

    useEffect(() => {
        const closeOutside = (event: PointerEvent) => {
            if (!root.current?.contains(event.target as Node)) setOpen(false);
        };
        const closeEscape = (event: KeyboardEvent) => {
            if (event.key === "Escape") setOpen(false);
        };
        document.addEventListener("pointerdown", closeOutside);
        document.addEventListener("keydown", closeEscape);
        return () => {
            document.removeEventListener("pointerdown", closeOutside);
            document.removeEventListener("keydown", closeEscape);
        };
    }, []);

    const choose = (index: number) => {
        const option = options[index];
        if (!option) return;
        onChange(option.value);
        setActive(index);
        setOpen(false);
    };

    const handleKeyDown = (event: React.KeyboardEvent<HTMLButtonElement>) => {
        if (event.key === "ArrowDown" || event.key === "ArrowUp") {
            event.preventDefault();
            if (!open) {
                setActive(Math.max(0, options.findIndex((option) => option.value === value)));
                setOpen(true);
            } else {
                setActive((current) => (current + (event.key === "ArrowDown" ? 1 : -1) + options.length) % options.length);
            }
        } else if (event.key === "Enter" || event.key === " ") {
            event.preventDefault();
            if (open) choose(active);
            else setOpen(true);
        }
    };

    return (
        <div className={`app-select${open ? " is-open" : ""}`} ref={root}>
            <button
                type="button"
                className="app-select-trigger"
                aria-label={ariaLabel}
                aria-haspopup="listbox"
                aria-expanded={open}
                aria-controls={listId}
                disabled={disabled || options.length === 0}
                onClick={() => {
                    setActive(Math.max(0, options.findIndex((option) => option.value === value)));
                    setOpen((current) => !current);
                }}
                onKeyDown={handleKeyDown}
            >
                <span>{selected?.label ?? "Select an option"}</span>
                <svg viewBox="0 0 20 20" aria-hidden="true"><path d="m5 7.5 5 5 5-5" /></svg>
            </button>
            {open && (
                <div className="app-select-menu" id={listId} role="listbox" aria-label={ariaLabel}>
                    {options.map((option, index) => (
                        <button
                            type="button"
                            role="option"
                            aria-selected={option.value === value}
                            className={`app-select-option${option.value === value ? " is-selected" : ""}${index === active ? " is-active" : ""}`}
                            key={option.value}
                            onMouseEnter={() => setActive(index)}
                            onClick={() => choose(index)}
                        >
                            <span>{option.label}</span>
                            {option.value === value && <span className="app-select-check" aria-hidden="true">✓</span>}
                        </button>
                    ))}
                </div>
            )}
        </div>
    );
}
