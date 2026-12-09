import { BrowserRouter, Routes, Route, Navigate } from 'react-router-dom'
import { AuthProvider } from './lib/auth'
import Public from './layouts/Public'
import ProtectedRoute from './layouts/ProtectedRoute'
import AuthForm from './pages/AuthForm'
import About from './pages/About'
import Home from './pages/Home'
import Stocks from './pages/Stocks'
import Activity from './pages/Activity'
import Privacy from './pages/Privacy'
import DeleteAccount from './pages/DeleteAccount'
import DatacatHome from './pages/datacat/DatacatHome'
import Endpoint from './pages/datacat/Endpoint'
import Connections from './pages/datacat/Connections'
import Ingester from './pages/datacat/Ingester'
import LoadRun from './pages/datacat/LoadRun'
import CableRun from './pages/datacat/CableRun'
import AutoscaleRun from './pages/datacat/AutoscaleRun'
import ConcurrencyRun from './pages/datacat/ConcurrencyRun'
import Deploys from './pages/datacat/Deploys'
import DCList from './layouts/datacat/DCList'
import NotFound from './pages/NotFound'

function App() {
  return (
    <BrowserRouter>
      <AuthProvider>
        <Routes>
          <Route element={<Public />}>
            <Route path="/" element={<Stocks />} />
            <Route path="/stocks/:symbol" element={<Stocks />} />
            <Route path="/about" element={<About />} />
            <Route path="/privacy" element={<Privacy />} />
            <Route path="/delete" element={<DeleteAccount />} />
          </Route>

          <Route element={<Public showSearch={false} />}>
            <Route path="/login" element={<AuthForm mode='login' key='login' />} />
            <Route path="/signup" element={<AuthForm mode='signup' key='signup' />} />
          </Route>

  				<Route element={<ProtectedRoute />}>
  					<Route path="/home" element={<Home />} />
          	<Route path="/activity" element={<Activity />} />
  				</Route>


          <Route element={<DCList />}>
            <Route path="/datacat" element={<DatacatHome />} />
            <Route path="/datacat/:method/*" element={<Endpoint />} />
            <Route path="/datacat/dependencies/" element={<Navigate to="/datacat#dependencies" replace />} />
            <Route path="/datacat/traces/" element={<Navigate to="/datacat#overview" replace />} />
            <Route path="/datacat/connections/" element={<Connections />} />
            <Route path="/datacat/uptime/" element={<Navigate to="/datacat#uptime" replace />} />
            <Route path="/datacat/ingester/" element={<Ingester />} />
            <Route path="/datacat/load/" element={<Navigate to="/datacat/load/http" replace />} />
            <Route path="/datacat/load/http" element={<LoadRun />} />
            <Route path="/datacat/load/ws" element={<CableRun />} />
            <Route path="/datacat/load/autoscale" element={<AutoscaleRun />} />
            <Route path="/datacat/load/concurrency" element={<ConcurrencyRun />} />
            <Route path="/datacat/deploys" element={<Deploys />} />
          </Route>

          <Route path="*" element={<NotFound />} />
        </Routes>
      </AuthProvider>
    </BrowserRouter>
  )
}

export default App
