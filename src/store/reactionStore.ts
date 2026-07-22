import { create } from 'zustand';
import { supabase } from '@/lib/supabase';
import { useMessageStore, Message } from '@/store/messageStore';

interface ReactionState {
  toggleHelpfulVote: (messageId: string, userId: string) => Promise<void>;
  toggleReaction: (messageId: string, userId: string, emoji: string) => Promise<void>;
}

// Re-read one message and push it into the message store.
//
// This replaces the old "touch messages.updated_at to trigger realtime" hack,
// which had two failure modes: it needed the table to be in the realtime
// publication, and the UPDATE policy only lets authors update their own row —
// so reacting to someone else's message never refreshed the count.
const refreshMessage = async (messageId: string) => {
  const { data, error } = await supabase
    .from('messages')
    .select('*, profiles(email, username), reactions(*), helpful_votes(*)')
    .eq('id', messageId)
    .maybeSingle();

  if (error || !data) {
    if (error) console.error('Error refreshing message:', error);
    return;
  }

  useMessageStore.getState().updateMessage({
    ...data,
    helpful_count: data.helpful_votes?.length || 0
  } as Message);
};

export const useReactionStore = create<ReactionState>(() => ({
  toggleHelpfulVote: async (messageId: string, userId: string) => {
    // maybeSingle, not single: single() treats "no vote yet" as an error.
    const { data } = await supabase
      .from('helpful_votes')
      .select('id')
      .eq('message_id', messageId)
      .eq('user_id', userId)
      .maybeSingle();

    const { error } = data
      ? await supabase.from('helpful_votes').delete().eq('id', data.id)
      : await supabase.from('helpful_votes').insert([{ message_id: messageId, user_id: userId }]);

    if (error) {
      console.error('Error toggling helpful vote:', error);
      return;
    }

    await refreshMessage(messageId);
  },

  toggleReaction: async (messageId: string, userId: string, emoji: string) => {
    const { data } = await supabase
      .from('reactions')
      .select('id')
      .eq('message_id', messageId)
      .eq('user_id', userId)
      .eq('emoji', emoji)
      .maybeSingle();

    const { error } = data
      ? await supabase.from('reactions').delete().eq('id', data.id)
      : await supabase.from('reactions').insert([{ message_id: messageId, user_id: userId, emoji }]);

    if (error) {
      console.error('Error toggling reaction:', error);
      return;
    }

    await refreshMessage(messageId);
  }
}));
