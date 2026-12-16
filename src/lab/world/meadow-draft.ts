import { Meadow } from "./meadow";

const key = "emeris.world.meadow.v1";

// Load offers one local working copy. It never writes to an opened file.
export class MeadowDraft {
  readonly edit = new Meadow();
  available = false;
  warning = "";
  private previous: string | null = null;

  constructor(private storage: () => Pick<Storage,"getItem"|"setItem"> = () => window.localStorage) {
    try {
      this.previous = storage().getItem(key);
    } catch {
      this.warning = "Local storage unavailable. Use Save as before closing.";
      return;
    }
    if (this.previous === null) return;
    try {
      this.edit.open(this.previous,false);
      this.available = true;
    } catch {
      this.warning = "The local draft could not be read. Use Save as to keep new work.";
    }
  }

  start() {
    this.edit.start(this.available);
    this.available = true;
  }

  open(text: string) {
    this.edit.open(text,this.available);
    this.available = true;
  }

  keep() {
    if (!this.available || this.warning) return;
    try {
      const store = this.storage();
      const text = this.edit.save();
      if (text === this.previous) return;
      if (store.getItem(key) !== this.previous) {
        this.warning = "The local draft changed elsewhere. Use Save as to keep this copy.";
        return;
      }
      store.setItem(key,text);
      this.previous = text;
    } catch {
      this.warning = "Could not update the local draft. Use Save as before closing.";
    }
  }
}
