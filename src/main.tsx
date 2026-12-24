import { createRoot } from "react-dom/client";
import { App } from "./App";
import "./app.css";

const code = location.pathname.match(/^\/t\/([^/]+)\/?$/)?.[1];
createRoot(document.getElementById("root")!).render(<App code={code} />);
