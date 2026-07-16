import { create } from 'zustand';
import { supabase } from '@/lib/supabase';

interface ReactionState {
  toggleHelpfulVote: (messageId: string, userId: string) => Promise<void>;
  toggleReaction: (messageId: string, userId: string, emoji: string) => Promise<void>;
}

export const useReactionStore = create<ReactionState>(() => ({
  toggleHelpfulVote: async (messageId: string, userId: string) => {
    // Check if vote exists
    const { data } = await supabase
      .from('helpful_votes')
      .select('id')
      .eq('message_id', messageId)
      .eq('user_id', userId)
      .single();

    if (data) {
      // Remove vote
      await supabase
        .from('helpful_votes')
        .delete()
        .eq('id', data.id);
    } else {
      // Add vote
      await supabase
        .from('helpful_votes')
        .insert([{ message_id: messageId, user_id: userId }]);
    }

    // The real-time subscription in ChatArea will pick up the Postgres changes on helpful_votes
    // implicitly if we had a trigger to update the 'messages' updated_at,
    // or we can handle it directly via state update in a robust version.
    // For this prototype, updating the message to trigger realtime might be needed.

    // Quick hack to trigger realtime update on the message:
    await supabase.from('messages').update({ updated_at: new Date().toISOString() }).eq('id', messageId);
  },

  toggleReaction: async (messageId: string, userId: string, emoji: string) => {
    const { data } = await supabase
      .from('reactions')
      .select('id')
      .eq('message_id', messageId)
      .eq('user_id', userId)
      .eq('emoji', emoji)
      .single();

    if (data) {
      await supabase.from('reactions').delete().eq('id', data.id);
    } else {
      await supabase.from('reactions').insert([{ message_id: messageId, user_id: userId, emoji }]);
    }
    await supabase.from('messages').update({ updated_at: new Date().toISOString() }).eq('id', messageId);
  }
}));
