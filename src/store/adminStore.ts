import { create } from 'zustand';
import { supabase } from '@/lib/supabase';

interface AdminState {
  togglePinMessage: (messageId: string, currentStatus: boolean) => Promise<void>;
  deleteUserMessage: (messageId: string) => Promise<void>;
  kickMember: (memberId: string) => Promise<void>;
}

export const useAdminStore = create<AdminState>(() => ({
  togglePinMessage: async (messageId: string, currentStatus: boolean) => {
    await supabase
      .from('messages')
      .update({ is_pinned: !currentStatus, updated_at: new Date().toISOString() })
      .eq('id', messageId);
  },

  deleteUserMessage: async (messageId: string) => {
    await supabase
      .from('messages')
      .delete()
      .eq('id', messageId);
  },

  kickMember: async (memberId: string) => {
    await supabase
      .from('bootcamp_members')
      .delete()
      .eq('id', memberId);
  }
}));
