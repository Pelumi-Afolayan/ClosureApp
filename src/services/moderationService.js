import { supabase } from '../lib/supabase'
import { createModerationRequests } from '../utils/moderationRequests'
export const moderationService = createModerationRequests(supabase)
