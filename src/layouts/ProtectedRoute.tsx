import '../stylesheets/authenticated.css'
import { Navigate, Outlet } from 'react-router-dom'
import Navbar from '../components/Navbar'
import useScrollToTop from '../hooks/useScrollToTop'

function ProtectedRoute() {
	const token = localStorage.getItem('authToken')
	useScrollToTop()
	
	if (!token) return <Navigate to="/" replace />
	
	return (
		<>
			<header><Navbar /></header>
			<Outlet />
		</>
		)
}

export default ProtectedRoute