import { createRoot } from "react-dom/client";
import { Admin } from "./Admin";
import { App } from "./App";
import "./app.css";

const code = location.pathname.match(/^\/t\/([^/]+)\/?$/)?.[1];
createRoot(document.getElementById("root")!).render(/^\/admin\/?$/.test(location.pathname) ? <Admin /> : <App code={code} />);
