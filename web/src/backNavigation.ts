type BackHandler = () => void;

const backHandlers: BackHandler[] = [];

export function registerBackHandler(handler: BackHandler) {
  backHandlers.push(handler);
  return () => {
    const index = backHandlers.lastIndexOf(handler);
    if (index >= 0) backHandlers.splice(index, 1);
  };
}

export function runBackHandler() {
  const handler = backHandlers.at(-1);
  if (!handler) return false;
  handler();
  return true;
}
