import { Link } from 'react-router'
import { HeartHandshake, ChevronRight } from 'lucide-react'
import { useCommunity } from '../hooks/useCommunity'
import '../styles/Community.css'
export default function CommunityEntry() {
  const community = useCommunity()
  if (!community?.visible) return null
  return <Link to="/community" className="community-entry">
    <HeartHandshake size={24} aria-hidden="true" />
    <span><strong>Community</strong><span>A little encouragement, shared without account details.</span></span>
    <ChevronRight size={20} aria-hidden="true" />
  </Link>
}
