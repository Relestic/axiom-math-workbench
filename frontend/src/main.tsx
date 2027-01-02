import React from "react";
import ReactDOM from "react-dom/client";
import Root from "./Root";
import { DataProvider } from "./app/DataProvider";
import { SessionProvider } from "./lib/session";
import { AIConnectionProvider } from "./modules/ai/connection";
import { WorkspaceBoundary } from "./components/WorkspaceBoundary";
import { installDiagnostics } from "./modules/diagnostics/runtime";
import "./styles.css";

const uninstallDiagnostics = installDiagnostics();
if (import.meta.hot) import.meta.hot.dispose(uninstallDiagnostics);

ReactDOM.createRoot(document.getElementById("root")!).render(
  <React.StrictMode>
    <WorkspaceBoundary scope="app" title="工作台暂时无法打开">
      <SessionProvider>
        <DataProvider>
          <AIConnectionProvider>
            <Root />
          </AIConnectionProvider>
        </DataProvider>
      </SessionProvider>
    </WorkspaceBoundary>
  </React.StrictMode>,
);
