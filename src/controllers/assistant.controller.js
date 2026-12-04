// libs
import { StatusCodes } from "http-status-codes";
// services
import * as assistantService from "../services/assistant.service.js";
// errors
import { CustomError } from "../errors/index.js";
// others
import { openSse, sendEvent } from "../utils/sse.js";

const STREAM_ERROR_MSG = "Assistant is temporarily unavailable, try later";

export const ask = async (req, res) => {
  const reply = await assistantService.ask(req.user.sub, req.body.question);

  res.status(StatusCodes.OK).json(reply);
};

export const askStream = async (req, res) => {
  const abort = new AbortController();

  res.on("close", () => {
    if (!res.writableEnded) abort.abort();
  });

  try {
    const { answer, refused, actions } = await assistantService.askStream(
      req.user.sub,
      req.body.question,
      {
        signal: abort.signal,
        onStart: () => openSse(res),
        onText: (text) => sendEvent(res, "delta", { text }),
        onTool: (tool) => sendEvent(res, "tool", tool),
        onAction: (action) => sendEvent(res, "action", action),
        onLimit: (limit) => sendEvent(res, "limit", limit),
      },
    );

    sendEvent(res, refused ? "refusal" : "done", { answer, actions });
  } catch (error) {
    if (!res.headersSent) throw error;

    if (!abort.signal.aborted) {
      if (!(error instanceof CustomError)) console.error(error);

      sendEvent(res, "error", { msg: STREAM_ERROR_MSG });
    }
  }

  res.end();
};

export const getMessages = async (req, res) => {
  const history = await assistantService.listMessages(req.user.sub);

  res.status(StatusCodes.OK).json(history);
};

export const clearMessages = async (req, res) => {
  await assistantService.clearMessages(req.user.sub);

  res.sendStatus(StatusCodes.NO_CONTENT);
};
