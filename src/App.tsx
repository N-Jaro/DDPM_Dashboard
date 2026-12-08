import { BrowserRouter, Routes, Route } from "react-router-dom";
import MainLayout from "../src/layout/MainLayout";
import { IncidentWorkflowProvider } from "./context/IncidentWorkflowContext";
import Dashboard from "./pages/Dashboard";
import IncidentWorkspace from "./pages/IncidentWorkspace";
import WaterManagement from "./pages/WaterManagement";
import Resources from "./pages/Resources";
import Notfound from "./pages/Notfound";
import LocalData from "./pages/LocalData";

function App() {
  return (
    <BrowserRouter>
      <IncidentWorkflowProvider>
        <Routes>
          <Route element={<MainLayout />}>
            {/* หน้าแรก ศูนย์บัญชาการ*/}
            <Route path="/" element={<Dashboard />} />
            {/* ข้อมูลจากพื้นที่ */}
            <Route path="/local-data" element={<LocalData />} />
            {/* สถานการณ์น้ำ */}
            <Route path="/water-management" element={<WaterManagement />} />
            {/* สรรพกำลัง */}
            <Route path="/resources" element={<Resources />} />
          </Route>
          <Route path="/incidents/:id" element={<IncidentWorkspace />} />

          <Route path="*" element={<Notfound />} />
        </Routes>
      </IncidentWorkflowProvider>
    </BrowserRouter>
  );
}

export default App;
