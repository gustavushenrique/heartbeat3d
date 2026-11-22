import { useEffect, useId, useRef, useState } from 'react';
import { useMutation, useQuery } from '@tanstack/react-query';
import { enviarImagemDeBanner, lerImagemDoAdmin } from '@/api/endpoints';
import { Button, Icon } from '@/components/ds';
import { notifyFromProblem } from '@/components/Toast';
import { errosDoServidor } from '@/features/admin/produtos/regras';
import styles from '@/features/admin/produtos/admin.module.css';
import own from './CampoDaImagem.module.css';

/** Os mesmos limites da RN-172, só para avisar antes de enviar; quem decide é o servidor. */
const TIPOS_ACEITOS = ['image/jpeg', 'image/png', 'image/webp'];
const MAX_BYTES = 2 * 1024 * 1024;

/**
 * O endereço local de um arquivo, para a prévia mostrar a imagem sem passar pela rota pública. O
 * endereço é liberado quando o arquivo muda ou o campo sai da tela, para não acumular memória.
 */
function useEnderecoLocal(arquivo: Blob | null | undefined): string | null {
  const [url, setUrl] = useState<string | null>(null);
  useEffect(() => {
    if (!arquivo) {
      setUrl(null);
      return;
    }
    const local = URL.createObjectURL(arquivo);
    setUrl(local);
    return () => {
      URL.revokeObjectURL(local);
    };
  }, [arquivo]);
  return url;
}

/**
 * A imagem de fundo do banner (RN-172). Escolher o arquivo já envia: o servidor confere tipo, tamanho
 * e dimensões e devolve o id, que vai no banner ao salvar. A imagem já salva é lida pela rota do
 * admin, que pede o token. `aoMudarPrevia` entrega à prévia o endereço local da imagem atual.
 */
export function CampoDaImagem({
  imagemId,
  urlSalva,
  erro,
  onChange,
  aoMudarPrevia,
}: {
  imagemId: string;
  /** A URL que a API devolveu para a imagem já salva no banner (rota do admin). */
  urlSalva?: string | null;
  erro?: string;
  onChange: (imagemId: string) => void;
  aoMudarPrevia: (url: string | null) => void;
}) {
  const uid = useId();
  const entrada = useRef<HTMLInputElement>(null);
  const [aviso, setAviso] = useState<string | null>(null);
  const [escolhido, setEscolhido] = useState<File | null>(null);

  // A imagem salva só é lida enquanto continua sendo a do banner: trocada, vale o arquivo escolhido.
  const lerSalva = !escolhido && !!urlSalva && !!imagemId && urlSalva.endsWith(imagemId);
  const salva = useQuery({
    queryKey: ['admin', 'banners', 'imagem', urlSalva],
    queryFn: ({ signal }) => lerImagemDoAdmin(urlSalva!, signal),
    enabled: lerSalva,
    staleTime: Infinity,
  });
  const local = useEnderecoLocal(escolhido ?? (lerSalva ? salva.data : null));
  const mostrada = imagemId ? local : null;

  useEffect(() => {
    aoMudarPrevia(mostrada);
  }, [mostrada, aoMudarPrevia]);

  const enviar = useMutation({
    mutationFn: enviarImagemDeBanner,
    onSuccess: (enviada, arquivo) => {
      setAviso(null);
      setEscolhido(arquivo);
      onChange(enviada.id);
    },
    onError: (err) => {
      const doCampo = errosDoServidor(err).arquivo;
      if (doCampo) setAviso(doCampo);
      else notifyFromProblem(err, { title: 'Não deu para enviar a imagem.' });
    },
  });

  const escolher = (arquivo: File | undefined) => {
    if (entrada.current) entrada.current.value = '';
    if (!arquivo) return;
    // Resposta rápida para o erro óbvio; o resto (dimensões, conteúdo de verdade) o servidor confere.
    if (!TIPOS_ACEITOS.includes(arquivo.type)) {
      setAviso('Envie uma imagem JPEG, PNG ou WebP. SVG precisa ser exportado em PNG antes.');
      return;
    }
    if (arquivo.size > MAX_BYTES) {
      setAviso('A imagem passa de 2 MB. Exporte com mais compressão ou em WebP.');
      return;
    }
    enviar.mutate(arquivo);
  };

  const mensagem = aviso ?? erro;
  return (
    <div className={styles.field}>
      <label htmlFor={`${uid}-arquivo`} className={styles.label}>
        Imagem de fundo
      </label>
      <div className={own.linha}>
        {mostrada ? (
          <img src={mostrada} alt="" className={own.miniatura} />
        ) : (
          <span className={own.vazia} aria-hidden="true">
            <Icon name="image" size={20} />
          </span>
        )}
        <input
          ref={entrada}
          id={`${uid}-arquivo`}
          type="file"
          accept={TIPOS_ACEITOS.join(',')}
          className={own.entrada}
          // O botão ao lado é o controle no teclado: o seletor escondido não entra no Tab duas vezes.
          tabIndex={-1}
          disabled={enviar.isPending}
          aria-invalid={mensagem ? true : undefined}
          aria-describedby={`${uid}-ajuda${mensagem ? ` ${uid}-erro` : ''}`}
          onChange={(e) => escolher(e.target.files?.[0])}
        />
        <Button
          type="button"
          variant="secondary"
          loading={enviar.isPending}
          aria-describedby={`${uid}-ajuda${mensagem ? ` ${uid}-erro` : ''}`}
          onClick={() => entrada.current?.click()}
        >
          {imagemId ? 'Trocar imagem' : 'Escolher imagem'}
        </Button>
        {imagemId && !enviar.isPending && (
          <Button
            type="button"
            variant="ghost"
            onClick={() => {
              setEscolhido(null);
              onChange('');
            }}
          >
            Remover
          </Button>
        )}
      </div>
      <span id={`${uid}-ajuda`} className={styles.help}>
        JPEG, PNG ou WebP, até 2 MB, com pelo menos 1600×600 pixels. Um véu escuro cobre a imagem para o texto ficar legível.
      </span>
      {mensagem && (
        <span id={`${uid}-erro`} className={styles.err} role="alert">
          <Icon name="alert" size={14} />
          {mensagem}
        </span>
      )}
    </div>
  );
}
