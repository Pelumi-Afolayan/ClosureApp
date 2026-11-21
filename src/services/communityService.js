import { supabase } from '../lib/supabase'
import { createCommunityRequests } from '../utils/communityRequests'
export const communityService = createCommunityRequests(supabase)
