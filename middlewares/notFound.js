const notFound = (req, res) => res.status(404).json({ msg: "Url not found!" });

module.exports = notFound;
