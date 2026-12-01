import { mount } from "svelte";
import "./styles/tokens.css";
import "./app.css";
import App from "./App.svelte";

if (import.meta.env.DEV)
  await (await import("./lib/devFixtures")).seedFixtures().catch(console.warn);

const app = mount(App, {
  target: document.getElementById("app")!,
});

export default app;
