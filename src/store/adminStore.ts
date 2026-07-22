import { create } from 'zustand';
import { supabase } from '@/lib/supabase';
import { useMessageStore } from '@/store/messageStore';

interface AdminState {
  togglePinMessage: (messageId: string, currentStatus: boolean) => Promise<void>;
  deleteUserMessage: (messageId: string) => Promise<void>;
}

export const useAdminStore = create<AdminState>(() => ({
  // Pinning goes through an RPC, not a direct UPDATE. The `Messages updatable.`
  // policy is deliberately author-only so nobody can rewrite someone else's
  // words — but that also blocked moderators from pinning. `toggle_pin_message`
  // is SECURITY DEFINER and checks the caller's bootcamp role, so it can flip
  // is_pinned (and only is_pinned) without granting write access to content.
  togglePinMessage: async (messageId: string, currentStatus: boolean) => {
    const { error } = await supabase.rpc('toggle_pin_message', {
      p_message_id: messageId,
      p_pinned: !currentStatus
    });

    if (error) {
      console.error('Error pinning message:', error);
      useMessageStore.setState({ error: error.message });
      return;
    }

    const { messages, updateMessage } = useMessageStore.getState();
    const target = messages.find(m => m.id === messageId);
    if (target) updateMessage({ ...target, is_pinned: !currentStatus });
  },

  deleteUserMessage: async (messageId: string) => {
    const { error } = await supabase
      .from('messages')
      .delete()
      .eq('id', messageId);

    if (error) {
      console.error('Error deleting message:', error);
      useMessageStore.setState({ error: error.message });
      return;
    }

    useMessageStore.getState().deleteMessage(messageId);
  }
}));
