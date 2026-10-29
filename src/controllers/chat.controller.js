// libs
import { StatusCodes } from "http-status-codes";
// services
import * as chatService from "../services/chat.service.js";

export const getConversation = async (req, res) => {
  const conversation = await chatService.getConversation(req.user.sub);

  res.status(StatusCodes.OK).json(conversation);
};

export const getMessages = async (req, res) => {
  const { before, limit } = req.query;

  const page = await chatService.listMessages(req.user.sub, { before, limit });

  res.status(StatusCodes.OK).json(page);
};

export const sendMessage = async (req, res) => {
  const { text, clientId } = req.body ?? {};

  const { message, created } = await chatService.sendMessage(req.user.sub, {
    text,
    clientId,
  });

  res.status(created ? StatusCodes.CREATED : StatusCodes.OK).json(message);
};

export const markRead = async (req, res) => {
  await chatService.markRead(req.user.sub, req.body?.lastMessageId);

  res.sendStatus(StatusCodes.NO_CONTENT);
};

export const listConversations = async (req, res) => {
  const conversations = await chatService.listConversations();

  res.status(StatusCodes.OK).json({ conversations });
};

export const getUserMessages = async (req, res) => {
  const { before, limit } = req.query;

  const page = await chatService.listUserMessages(req.params.userId, {
    before,
    limit,
  });

  res.status(StatusCodes.OK).json(page);
};

export const sendAdminMessage = async (req, res) => {
  const message = await chatService.sendAdminMessage(req.params.userId, {
    text: req.body?.text,
  });

  res.status(StatusCodes.CREATED).json(message);
};

export const markUserRead = async (req, res) => {
  await chatService.markUserRead(req.params.userId, req.body?.lastMessageId);

  res.sendStatus(StatusCodes.NO_CONTENT);
};
