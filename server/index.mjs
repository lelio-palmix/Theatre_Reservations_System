import express from 'express';
import morgan from 'morgan'; // logging middleware 
import cors from 'cors';

/*** init express and set-up the middlewares ***/
const app = express();
app.use(morgan('dev'));
app.use(express.json());
app.use(cors());

/** Set up and enable Cross-Origin Resource Sharing (CORS) **/
const corsOptions = {
  origin: 'http://localhost:5173',
  credentials: true,
};
app.use(cors(corsOptions));

/*** Activate the server ***/
const PORT = 3001;
app.listen(PORT, (err) => {
  if (err)
    console.error(err);
  else
    console.log(`Server listening at http://localhost:${PORT}`);
});