import { useEffect, useRef, useState } from "react";
import { useNavigate } from "react-router-dom";
import type {
  ChatMessage,
  MessageListItem,
} from "@shared/types";
import { conversationReducer } from "../state";
import { connectEvents, createConversation, sendMessage } from "../api";

interface PendingSend {
  conversationId: string;
  text: string;
  message: ChatMessage;
  skills?: string[];
}

export function useConversationStream(conversationId?: string) {

  const navigate = useNavigate();
  const [messageState, setMessageState] = useState<{
    conversationId?: string;
    items: MessageListItem[];
  }>({ items: [] });
  const [errorState, setErrorState] = useState<{
    conversationId?: string;
    message: string;
  }>({ message: "" });
  const [loading, setLoading] = useState(false);
  const pendingSend = useRef<PendingSend | null>(null);

  const messageItems =
    messageState.conversationId === conversationId ? messageState.items : [];

  useEffect(() => {
    if (!conversationId) return;
    connectEvents(
      conversationId,
      (event) => {
        setMessageState(current => {
          return {
            conversationId,
            items: conversationReducer(
              current.conversationId === conversationId ? current.items : [],
              {
                type: "event",
                event
              }
            )
          }
        })
      },
      () => { setErrorState({ conversationId, message: "连接失败" }) },
      () => {
        const pending = pendingSend.current;
        if (!pending || pending.conversationId != conversationId) return;
        pendingSend.current = null;

        setMessageState((current) => ({
          conversationId,
          items: conversationReducer(
            current.conversationId === conversationId ? current.items : [],
            { type: "optimistic-user", message: pending.message },
          ),
        }));

        send(conversationId, pending.text);
      }
    )

  }, [conversationId]);


  async function send(conversationId: string, input: string) {
    setLoading(true);
    setErrorState({ conversationId, message: "" })
    try {
      sendMessage(conversationId, input);
    } catch (error) {
      setErrorState({
        conversationId,
        message: (error as Error)?.message || "未知错误"
      })
      setLoading(false);
    }

  }

  async function submit(value: string) {
    const text = value.trim();
    if (!text || loading) return;

    const message: ChatMessage = {
      id: "pending-" + Date.now(),
      role: "user",
      text,
      images: [],
      pending: true,
    };

    if (!conversationId) {
      setLoading(true);
      setErrorState({ conversationId, message: "" });

      try {
        const conversationResposne = await createConversation();
        const conversationId = conversationResposne.conversation.id;
        pendingSend.current = {
          conversationId,
          text,
          message
        };
        navigate(`/conversation/${conversationId}`);
      } catch (error) {
        setErrorState({ conversationId, message: (error as Error)?.message || "未知错误" });
      } finally {
        setLoading(false);
      }
      return;
    };

    setMessageState((current) => ({
      conversationId,
      items: conversationReducer(
        current.conversationId === conversationId ? current.items : [],
        { type: "optimistic-user", message },
      ),
    }));
    await send(conversationId, text);
    setLoading(true);
    //if (!conversationId) navigate("/conversation/" + conversationId);
  }

  return { messageItems, loading, error: "", send: submit };

}

