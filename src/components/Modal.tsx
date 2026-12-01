import { For } from "solid-js";

export interface ModalButton {
  label: string;
  value: string;
  danger?: boolean;
}

interface Props {
  title: string;
  message: string;
  buttons: ModalButton[];
  onSelect: (value: string) => void;
}

export default function Modal(props: Props) {
  return (
    <div class="overlay" onClick={(event) => event.stopPropagation()}>
      <div class="dialog">
        <div class="dialog-caption">
          <span class="dialog-caption-title">{props.title}</span>
        </div>
        <div class="dialog-message">{props.message}</div>
        <div class="dialog-actions">
          <For each={props.buttons}>
            {(button) => (
              <button
                class="btn"
                classList={{ danger: button.danger, primary: !button.danger && button === props.buttons[props.buttons.length - 1] }}
                onClick={() => props.onSelect(button.value)}
              >
                {button.label}
              </button>
            )}
          </For>
        </div>
      </div>
    </div>
  );
}
