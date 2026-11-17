// libs
import { StatusCodes } from "http-status-codes";
// services
import * as assistantService from "../services/assistant.service.js";

export const ask = async (req, res) => {
  const reply = await assistantService.ask(req.user.sub, req.body.question);

  res.status(StatusCodes.OK).json(reply);
};

export const getMessages = async (req, res) => {
  const history = await assistantService.listMessages(req.user.sub);

  res.status(StatusCodes.OK).json(history);
};

export const clearMessages = async (req, res) => {
  await assistantService.clearMessages(req.user.sub);

  res.sendStatus(StatusCodes.NO_CONTENT);
};
