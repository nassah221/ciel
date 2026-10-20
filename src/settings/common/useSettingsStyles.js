import { makeStyles } from 'tss-react/mui';

export default makeStyles()((theme) => ({
  table: {
    marginBottom: theme.spacing(10),
  },
  columnAction: {
    width: '1%',
    paddingRight: theme.spacing(1),
  },
  container: {
    width: '100%',
    maxWidth: 'var(--page-max-width, 680px) !important',
    marginLeft: 'auto',
    marginRight: 'auto',
    marginTop: 0,
    paddingTop: 'var(--page-pad-top, 14px)',
    paddingBottom: 'var(--page-pad-bottom, 24px)',
    paddingLeft: 'var(--page-pad-x, 14px) !important',
    paddingRight: 'var(--page-pad-x, 14px) !important',
    display: 'flex',
    flexDirection: 'column',
    gap: 'var(--card-gap, 12px)',
    boxSizing: 'border-box',
  },
  buttons: {
    margin: 0,
    display: 'flex',
    justifyContent: 'space-evenly',
    gap: 'var(--card-gap, 12px)',
    '& > *': {
      flexBasis: '33%',
    },
  },
  details: {
    display: 'flex',
    flexDirection: 'column',
    gap: theme.spacing(2),
    paddingBottom: theme.spacing(3),
  },
  verticalActions: {
    display: 'flex',
    flexDirection: 'column',
  },
}));
