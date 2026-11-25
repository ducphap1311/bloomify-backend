// libs
import { Router } from "express";
import swaggerUi from "swagger-ui-express";
// others
import { openapiDocument } from "../docs/openapi/index.js";

const docsRouter = Router();

const requireDocsEnabled = (req, res, next) => {
  if (process.env.API_DOCS?.trim() !== "on") return next("router");

  next();
};

docsRouter.use(requireDocsEnabled);
docsRouter.route("/openapi.json").get((req, res) => res.json(openapiDocument));
docsRouter.use(
  "/",
  swaggerUi.serve,
  swaggerUi.setup(openapiDocument, {
    customSiteTitle: "Bloomify API",
    swaggerOptions: { persistAuthorization: true },
  }),
);

export default docsRouter;
